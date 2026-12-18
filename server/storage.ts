import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  Difficulty,
  MatchHistoryRecord,
  PlayerStatsRecord,
  RoomSettings,
  SavedPresetRecord,
} from '../src/shared/types.ts';

export class StorageUnavailableError extends Error {
  constructor(message = 'Speicher vorübergehend nicht erreichbar.') {
    super(message);
    this.name = 'StorageUnavailableError';
  }
}

function isServerlessEnv(): boolean {
  return Boolean(
    process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NOW_REGION
  );
}

function getKvRestConfig(): { url: string; token: string } | null {
  const url = (
    process.env.KV_REST_API_URL ||
    process.env.UPSTASH_REDIS_REST_URL ||
    ''
  ).trim();
  const token = (
    process.env.KV_REST_API_TOKEN ||
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    ''
  ).trim();
  if (!url || !token) return null;
  return { url, token };
}

function getRedisUrl(): string | null {
  const url = (process.env.REDIS_URL || process.env.KV_URL || '').trim();
  return url ? url : null;
}

const ROOM_TTL_SEC = 60 * 60 * 6; // 6 hours

// Atomic compare-and-swap Lua script shared by Upstash REST & standard Redis
const CAS_ROOM_LUA = `
local exists = redis.call('EXISTS', KEYS[1])
local exp = tonumber(ARGV[1])
if exists == 0 then
  if exp ~= -1 then return 0 end
else
  if exp == -1 then return 0 end
  local cur = tonumber(redis.call('GET', KEYS[2]) or '-1')
  if cur ~= -1 and cur ~= exp then return 0 end
end
redis.call('SET', KEYS[1], ARGV[3], 'EX', tonumber(ARGV[4]))
redis.call('SET', KEYS[2], ARGV[2], 'EX', tonumber(ARGV[4]))
redis.call('SADD', KEYS[3], ARGV[5])
return 1
`;

// ==================== 1. UPSTASH / VERCEL KV REST ====================
async function kvRestCommand<T = unknown>(args: (string | number)[]): Promise<T | null> {
  const cfg = getKvRestConfig();
  if (!cfg) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(cfg.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new StorageUnavailableError(`KV HTTP ${res.status}`);
    }
    const data = (await res.json()) as { result?: T; error?: string };
    if (data.error) {
      throw new StorageUnavailableError(data.error);
    }
    return data.result ?? null;
  } catch (err) {
    if (err instanceof StorageUnavailableError) throw err;
    throw new StorageUnavailableError('KV-Verbindung unterbrochen.');
  } finally {
    clearTimeout(timeout);
  }
}

// ==================== 2. STANDARD REDIS (REDIS_URL via ioredis) ====================
interface RedisLikeClient {
  get(key: string): Promise<string | null>;
  mget(...keys: string[]): Promise<Array<string | null>>;
  set(key: string, value: string, mode?: string, duration?: number): Promise<unknown>;
  del(...keys: string[]): Promise<number>;
  sadd(key: string, ...members: string[]): Promise<number>;
  srem(key: string, ...members: string[]): Promise<number>;
  smembers(key: string): Promise<string[]>;
  hget(key: string, field: string): Promise<string | null>;
  hset(key: string, field: string, value: string): Promise<number>;
  hsetnx(key: string, field: string, value: string): Promise<number>;
  hgetall(key: string): Promise<Record<string, string>>;
  hdel(key: string, ...fields: string[]): Promise<number>;
  hvals(key: string): Promise<string[]>;
  lpush(key: string, ...values: string[]): Promise<number>;
  ltrim(key: string, start: number, stop: number): Promise<unknown>;
  lrange(key: string, start: number, stop: number): Promise<string[]>;
  lrem(key: string, count: number, value: string): Promise<number>;
  eval(script: string, numkeys: number, ...args: (string | number)[]): Promise<unknown>;
  on?(event: string, listener: (...args: unknown[]) => void): void;
  status?: string;
  connect?(): Promise<void>;
}

let redisClientPromise: Promise<RedisLikeClient> | null = null;
let redisClientUrl = '';

async function getRedisClient(): Promise<RedisLikeClient | null> {
  const url = getRedisUrl();
  if (!url) return null;
  if (!redisClientPromise || redisClientUrl !== url) {
    redisClientUrl = url;
    redisClientPromise = (async () => {
      try {
        // Literal import allows Vercel NFT to trace pure-JS ioredis when REDIS_URL is used
        const mod = (await import('ioredis')) as unknown as {
          default?: new (u: string, opts: Record<string, unknown>) => RedisLikeClient;
        };
        const RedisCtor = mod.default;
        if (!RedisCtor) {
          throw new StorageUnavailableError('ioredis konnte nicht geladen werden.');
        }
        const client = new RedisCtor(url, {
          lazyConnect: true,
          maxRetriesPerRequest: 2,
          enableReadyCheck: false,
          connectTimeout: 4000,
          commandTimeout: 5000,
          tls: url.startsWith('rediss://') ? { rejectUnauthorized: false } : undefined,
        });
        client.on?.('error', () => {
          // Handled per-command via StorageUnavailableError
        });
        if (client.connect && client.status === 'wait') {
          await client.connect();
        }
        return client;
      } catch (err) {
        redisClientPromise = null;
        if (err instanceof StorageUnavailableError) throw err;
        throw new StorageUnavailableError('Redis-Verbindung fehlgeschlagen.');
      }
    })();
  }
  return redisClientPromise;
}

async function runRedis<T>(fn: (client: RedisLikeClient) => Promise<T>): Promise<T> {
  let client = await getRedisClient();
  if (client?.status === 'end') {
    redisClientPromise = null;
    client = await getRedisClient();
  }
  if (!client) throw new StorageUnavailableError('Kein Redis konfiguriert.');
  try {
    return await fn(client);
  } catch (err) {
    if (client.status === 'end') {
      redisClientPromise = null;
    }
    if (err instanceof StorageUnavailableError) throw err;
    throw new StorageUnavailableError('Redis-Abfrage fehlgeschlagen.');
  }
}

// ==================== 3. LOCAL SQLITE (persistent Node only) ====================
type SqliteDb = {
  prepare: (sql: string) => {
    get: (...args: unknown[]) => unknown;
    all: (...args: unknown[]) => unknown[];
    run: (...args: unknown[]) => { lastInsertRowid?: number | bigint; changes?: number };
  };
  exec: (sql: string) => void;
  pragma: (sql: string) => void;
  transaction: <T>(fn: () => T) => () => T;
};

let sqlitePromise: Promise<SqliteDb | null> | null = null;

async function getSqliteDb(): Promise<SqliteDb | null> {
  if (isServerlessEnv()) return null;
  if (!sqlitePromise) {
    sqlitePromise = (async () => {
      try {
        // Dynamic name prevents static serverless bundlers from pulling native binary
        const modName = 'better-sqlite3';
        const mod = (await import(/* @vite-ignore */ modName)) as {
          default: new (filename: string) => unknown;
        };
        const Database = mod.default;
        const dataDir = path.resolve(process.cwd(), 'data');
        if (!fs.existsSync(dataDir)) {
          fs.mkdirSync(dataDir, { recursive: true });
        }
        const db = new Database(path.join(dataDir, 'krilltiefe.db')) as SqliteDb;
        db.pragma('journal_mode = WAL');
        db.exec(`
          CREATE TABLE IF NOT EXISTS player_stats (
            player_key TEXT PRIMARY KEY,
            player_name TEXT NOT NULL,
            games_played INTEGER NOT NULL DEFAULT 0,
            games_won INTEGER NOT NULL DEFAULT 0,
            total_score INTEGER NOT NULL DEFAULT 0,
            total_depth_meters INTEGER NOT NULL DEFAULT 0,
            best_match_score INTEGER NOT NULL DEFAULT 0,
            best_single_word TEXT NOT NULL DEFAULT '',
            best_single_word_points INTEGER NOT NULL DEFAULT 0,
            correct_words INTEGER NOT NULL DEFAULT 0,
            wrong_attempts INTEGER NOT NULL DEFAULT 0,
            krillion_hits INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS match_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            room_code TEXT NOT NULL,
            winner_name TEXT NOT NULL,
            winner_score INTEGER NOT NULL,
            winner_depth INTEGER NOT NULL,
            player_count INTEGER NOT NULL,
            total_rounds INTEGER NOT NULL,
            difficulty TEXT NOT NULL,
            finished_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS saved_presets (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            settings_json TEXT NOT NULL,
            created_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS rooms (
            code TEXT PRIMARY KEY,
            state_json TEXT NOT NULL,
            version INTEGER NOT NULL DEFAULT 1,
            updated_at INTEGER NOT NULL
          );

          CREATE TABLE IF NOT EXISTS semantic_cache (
            cache_key TEXT PRIMARY KEY,
            value_json TEXT NOT NULL,
            expires_at INTEGER NOT NULL
          );

          CREATE TABLE IF NOT EXISTS kt_kv (
            k TEXT PRIMARY KEY,
            v TEXT NOT NULL,
            expires_at INTEGER
          );

          CREATE TABLE IF NOT EXISTS kt_hash (
            hk TEXT NOT NULL,
            f TEXT NOT NULL,
            v TEXT NOT NULL,
            PRIMARY KEY (hk, f)
          );
        `);
        // Safe migration for pre-existing rooms table without version column
        try {
          db.exec('ALTER TABLE rooms ADD COLUMN version INTEGER NOT NULL DEFAULT 1');
        } catch {
          // Column already exists
        }
        return db;
      } catch {
        return null;
      }
    })();
  }
  return sqlitePromise;
}

// ==================== 4. ATOMIC /tmp JSON FALLBACK ====================
interface FallbackStoreData {
  rooms: Record<string, string>;
  roomVersions?: Record<string, number>;
  stats: Record<string, PlayerStatsRecord>;
  matches: MatchHistoryRecord[];
  presets: SavedPresetRecord[];
  nextId: number;
  kv?: Record<string, { v: string; exp?: number }>;
  hashes?: Record<string, Record<string, string>>;
}

const TMP_STORE_FILE = '/tmp/krilltiefe_store.json';

function loadFallbackStore(): FallbackStoreData {
  try {
    if (fs.existsSync(TMP_STORE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(TMP_STORE_FILE, 'utf8')) as FallbackStoreData;
      if (parsed && typeof parsed === 'object') {
        return {
          rooms: parsed.rooms ?? {},
          roomVersions: parsed.roomVersions ?? {},
          stats: parsed.stats ?? {},
          matches: Array.isArray(parsed.matches) ? parsed.matches : [],
          presets: Array.isArray(parsed.presets) ? parsed.presets : [],
          nextId: Number(parsed.nextId) || 1,
          kv: parsed.kv && typeof parsed.kv === 'object' ? parsed.kv : {},
          hashes: parsed.hashes && typeof parsed.hashes === 'object' ? parsed.hashes : {},
        };
      }
    }
  } catch {
    // Corrupted partial write — start clean
  }
  return {
    rooms: {},
    roomVersions: {},
    stats: {},
    matches: [],
    presets: [],
    nextId: 1,
    kv: {},
    hashes: {},
  };
}

function saveFallbackStore(data: FallbackStoreData): void {
  try {
    const tmpPath = `${TMP_STORE_FILE}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data), 'utf8');
    fs.renameSync(tmpPath, TMP_STORE_FILE);
  } catch {
    // Ignore read-only /tmp edge cases
  }
}

// ==================== ROOM PERSISTENCE ====================
function extractVersionFromJson(json: string, fallback = 1): number {
  try {
    const parsed = JSON.parse(json) as { version?: unknown };
    const v = Number(parsed?.version);
    if (Number.isFinite(v) && v >= 1) return Math.floor(v);
  } catch {}
  return fallback;
}

export async function saveRoomStateJson(
  code: string,
  json: string,
  explicitVersion?: number
): Promise<void> {
  const ver = explicitVersion ?? extractVersionFromJson(json, 1);

  if (getKvRestConfig()) {
    await kvRestCommand(['SET', `kt:room:${code}`, json, 'EX', ROOM_TTL_SEC]);
    await kvRestCommand(['SET', `kt:roomver:${code}`, String(ver), 'EX', ROOM_TTL_SEC]);
    await kvRestCommand(['SADD', 'kt:rooms:index', code]);
    return;
  }

  if (getRedisUrl()) {
    await runRedis(async (client) => {
      await client.set(`kt:room:${code}`, json, 'EX', ROOM_TTL_SEC);
      await client.set(`kt:roomver:${code}`, String(ver), 'EX', ROOM_TTL_SEC);
      await client.sadd('kt:rooms:index', code);
    });
    return;
  }

  const db = await getSqliteDb();
  if (db) {
    db.prepare(
      `INSERT INTO rooms (code, state_json, version, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(code) DO UPDATE SET state_json = excluded.state_json, version = excluded.version, updated_at = excluded.updated_at`
    ).run(code, json, ver, Date.now());
    return;
  }

  const store = loadFallbackStore();
  store.rooms[code] = json;
  store.roomVersions = store.roomVersions ?? {};
  store.roomVersions[code] = ver;
  saveFallbackStore(store);
}

/**
 * Atomic compare-and-swap room save.
 * Pass expectedVersion = -1 to create a brand new room only if absent.
 * Returns true if the write succeeded, false on version conflict (caller should reload and retry).
 */
export async function compareAndSwapRoomStateJson(
  code: string,
  expectedVersion: number,
  nextVersion: number,
  json: string
): Promise<boolean> {
  if (getKvRestConfig()) {
    const res = await kvRestCommand<number>([
      'EVAL',
      CAS_ROOM_LUA,
      3,
      `kt:room:${code}`,
      `kt:roomver:${code}`,
      'kt:rooms:index',
      expectedVersion,
      nextVersion,
      json,
      ROOM_TTL_SEC,
      code,
    ]);
    return Number(res) === 1;
  }

  if (getRedisUrl()) {
    return await runRedis(async (client) => {
      const res = await client.eval(
        CAS_ROOM_LUA,
        3,
        `kt:room:${code}`,
        `kt:roomver:${code}`,
        'kt:rooms:index',
        expectedVersion,
        nextVersion,
        json,
        ROOM_TTL_SEC,
        code
      );
      return Number(res) === 1;
    });
  }

  const db = await getSqliteDb();
  if (db) {
    const tx = db.transaction(() => {
      const existing = db
        .prepare('SELECT version FROM rooms WHERE code = ?')
        .get(code) as { version?: number } | undefined;
      if (!existing) {
        if (expectedVersion !== -1) return false;
        db.prepare(
          'INSERT INTO rooms (code, state_json, version, updated_at) VALUES (?, ?, ?, ?)'
        ).run(code, json, nextVersion, Date.now());
        return true;
      }
      const cur = Number(existing.version ?? 1);
      if (cur !== expectedVersion) return false;
      const r = db
        .prepare('UPDATE rooms SET state_json = ?, version = ?, updated_at = ? WHERE code = ? AND version = ?')
        .run(json, nextVersion, Date.now(), code, expectedVersion);
      return (r.changes ?? 0) === 1;
    });
    return tx();
  }

  const store = loadFallbackStore();
  store.roomVersions = store.roomVersions ?? {};
  const exists = Object.prototype.hasOwnProperty.call(store.rooms, code);
  if (!exists) {
    if (expectedVersion !== -1) return false;
  } else {
    const cur = store.roomVersions[code] ?? extractVersionFromJson(store.rooms[code], 1);
    if (cur !== expectedVersion) return false;
  }
  store.rooms[code] = json;
  store.roomVersions[code] = nextVersion;
  saveFallbackStore(store);
  return true;
}

export async function loadRoomStateWithVersion(
  code: string
): Promise<{ json: string; version: number } | null> {
  if (getKvRestConfig()) {
    const pair = await kvRestCommand<Array<string | null>>([
      'MGET',
      `kt:room:${code}`,
      `kt:roomver:${code}`,
    ]);
    const raw = Array.isArray(pair) ? pair[0] : null;
    if (!raw) return null;
    const rawVer = Array.isArray(pair) ? Number(pair[1]) : NaN;
    const version = Number.isFinite(rawVer) && rawVer >= 1
      ? Math.floor(rawVer)
      : extractVersionFromJson(raw, 1);
    return { json: raw, version };
  }

  if (getRedisUrl()) {
    return await runRedis(async (client) => {
      const [raw, rawVer] = await client.mget(`kt:room:${code}`, `kt:roomver:${code}`);
      if (!raw) return null;
      const parsedVer = Number(rawVer);
      const version = Number.isFinite(parsedVer) && parsedVer >= 1
        ? Math.floor(parsedVer)
        : extractVersionFromJson(raw, 1);
      return { json: raw, version };
    });
  }

  const db = await getSqliteDb();
  if (db) {
    const row = db
      .prepare('SELECT state_json, version FROM rooms WHERE code = ?')
      .get(code) as { state_json?: string; version?: number } | undefined;
    if (!row?.state_json) return null;
    return {
      json: row.state_json,
      version: Number(row.version ?? 1),
    };
  }

  const store = loadFallbackStore();
  const raw = store.rooms[code];
  if (!raw) return null;
  const version = store.roomVersions?.[code] ?? extractVersionFromJson(raw, 1);
  return { json: raw, version };
}

export async function loadRoomStateJson(code: string): Promise<string | null> {
  const loaded = await loadRoomStateWithVersion(code);
  return loaded ? loaded.json : null;
}

export async function deleteRoomStateJson(code: string): Promise<void> {
  if (getKvRestConfig()) {
    await kvRestCommand(['DEL', `kt:room:${code}`, `kt:roomver:${code}`]);
    await kvRestCommand(['SREM', 'kt:rooms:index', code]);
    return;
  }

  if (getRedisUrl()) {
    await runRedis(async (client) => {
      await client.del(`kt:room:${code}`, `kt:roomver:${code}`);
      await client.srem('kt:rooms:index', code);
    });
    return;
  }

  const db = await getSqliteDb();
  if (db) {
    db.prepare('DELETE FROM rooms WHERE code = ?').run(code);
    return;
  }

  const store = loadFallbackStore();
  delete store.rooms[code];
  if (store.roomVersions) delete store.roomVersions[code];
  saveFallbackStore(store);
}

export async function listStoredRoomCodes(): Promise<string[]> {
  if (getKvRestConfig()) {
    const res = await kvRestCommand<string[]>(['SMEMBERS', 'kt:rooms:index']);
    return Array.isArray(res) ? res : [];
  }

  if (getRedisUrl()) {
    return await runRedis(async (client) => {
      const res = await client.smembers('kt:rooms:index');
      return Array.isArray(res) ? res : [];
    });
  }

  const db = await getSqliteDb();
  if (db) {
    const cutoff = Date.now() - ROOM_TTL_SEC * 1000;
    const rows = db
      .prepare('SELECT code FROM rooms WHERE updated_at >= ?')
      .all(cutoff) as Array<{ code: string }>;
    return rows.map((r) => r.code);
  }

  const store = loadFallbackStore();
  return Object.keys(store.rooms);
}

// ==================== PERSISTENT SEMANTIC VERIFICATION CACHE ====================
const DEFAULT_SEMANTIC_CACHE_TTL_SEC = 60 * 60 * 24 * 30; // 30 days
let semanticCacheWriteCount = 0;

function hashSemanticCacheKey(cacheKey: string): string {
  const digest = crypto.createHash('sha256').update(cacheKey).digest('hex').slice(0, 32);
  return `kt:semcache:${digest}`;
}

export async function getSemanticCacheAsync(cacheKey: string): Promise<string | null> {
  try {
    const storageKey = hashSemanticCacheKey(cacheKey);

    if (getKvRestConfig()) {
      const raw = await kvRestCommand<string>(['GET', storageKey]);
      return typeof raw === 'string' && raw.length > 0 ? raw : null;
    }

    if (getRedisUrl()) {
      const raw = await runRedis((client) => client.get(storageKey));
      return typeof raw === 'string' && raw.length > 0 ? raw : null;
    }

    const db = await getSqliteDb();
    if (db) {
      const row = db
        .prepare('SELECT value_json, expires_at FROM semantic_cache WHERE cache_key = ?')
        .get(storageKey) as { value_json?: string; expires_at?: number } | undefined;
      if (!row?.value_json) return null;
      if (Number(row.expires_at ?? 0) <= Date.now()) {
        db.prepare('DELETE FROM semantic_cache WHERE cache_key = ?').run(storageKey);
        return null;
      }
      return String(row.value_json);
    }

    return null;
  } catch {
    return null;
  }
}

export async function setSemanticCacheAsync(
  cacheKey: string,
  valueJson: string,
  ttlSec = DEFAULT_SEMANTIC_CACHE_TTL_SEC
): Promise<void> {
  try {
    const safeTtl = Math.max(60, Math.min(365 * 86400, Math.floor(ttlSec)));
    const storageKey = hashSemanticCacheKey(cacheKey);

    if (getKvRestConfig()) {
      await kvRestCommand(['SET', storageKey, valueJson, 'EX', safeTtl]);
      return;
    }

    if (getRedisUrl()) {
      await runRedis((client) => client.set(storageKey, valueJson, 'EX', safeTtl));
      return;
    }

    const db = await getSqliteDb();
    if (db) {
      const now = Date.now();
      db.prepare(
        `INSERT INTO semantic_cache (cache_key, value_json, expires_at)
         VALUES (?, ?, ?)
         ON CONFLICT(cache_key) DO UPDATE SET value_json = excluded.value_json, expires_at = excluded.expires_at`
      ).run(storageKey, valueJson, now + safeTtl * 1000);
      semanticCacheWriteCount += 1;
      if (semanticCacheWriteCount % 200 === 0) {
        db.prepare('DELETE FROM semantic_cache WHERE expires_at <= ?').run(now);
      }
    }
  } catch {
    // Persistent cache failures must never affect word verification
  }
}

// ==================== STATS, LEADERBOARD, MATCHES & PRESETS ====================
export async function recordWordAttemptStatAsync(
  playerKey: string,
  playerName: string,
  accepted: boolean,
  word: string,
  points: number,
  isKrillion: boolean
): Promise<void> {
  try {
    const now = new Date().toISOString();
    const db = await getSqliteDb();
    if (db) {
      const existing = db
        .prepare('SELECT * FROM player_stats WHERE player_key = ?')
        .get(playerKey) as Record<string, unknown> | undefined;
      if (!existing) {
        db.prepare(
          `INSERT INTO player_stats (
            player_key, player_name, correct_words, wrong_attempts,
            best_single_word, best_single_word_points, krillion_hits, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          playerKey,
          playerName,
          accepted ? 1 : 0,
          accepted ? 0 : 1,
          accepted ? word : '',
          accepted ? points : 0,
          accepted && isKrillion ? 1 : 0,
          now
        );
        return;
      }
      const prevBestPts = Number(existing.best_single_word_points || 0);
      const newBestWord =
        accepted && points >= prevBestPts ? word : String(existing.best_single_word || '');
      const newBestPts = accepted && points >= prevBestPts ? points : prevBestPts;
      db.prepare(
        `UPDATE player_stats
         SET player_name = ?,
             correct_words = correct_words + ?,
             wrong_attempts = wrong_attempts + ?,
             best_single_word = ?,
             best_single_word_points = ?,
             krillion_hits = krillion_hits + ?,
             updated_at = ?
         WHERE player_key = ?`
      ).run(
        playerName,
        accepted ? 1 : 0,
        accepted ? 0 : 1,
        newBestWord,
        newBestPts,
        accepted && isKrillion ? 1 : 0,
        now,
        playerKey
      );
      return;
    }

    const current = await getPlayerStatsAsync(playerKey);
    const updated: PlayerStatsRecord = current ?? {
      playerKey,
      playerName,
      gamesPlayed: 0,
      gamesWon: 0,
      totalScore: 0,
      totalDepthMeters: 0,
      bestMatchScore: 0,
      bestSingleWord: '',
      bestSingleWordPoints: 0,
      correctWords: 0,
      wrongAttempts: 0,
      krillionHits: 0,
      updatedAt: now,
    };
    updated.playerName = playerName;
    updated.correctWords += accepted ? 1 : 0;
    updated.wrongAttempts += accepted ? 0 : 1;
    if (accepted && points >= updated.bestSingleWordPoints) {
      updated.bestSingleWord = word;
      updated.bestSingleWordPoints = points;
    }
    if (accepted && isKrillion) updated.krillionHits += 1;
    updated.updatedAt = now;

    if (getKvRestConfig()) {
      await kvRestCommand(['HSET', 'kt:stats', playerKey, JSON.stringify(updated)]);
    } else if (getRedisUrl()) {
      await runRedis((c) => c.hset('kt:stats', playerKey, JSON.stringify(updated)));
    } else {
      const store = loadFallbackStore();
      store.stats[playerKey] = updated;
      saveFallbackStore(store);
    }
  } catch {
    // Stats persistence must never break active gameplay
  }
}

export async function recordMatchCompletionAsync(params: {
  roomCode: string;
  difficulty: Difficulty;
  totalRounds: number;
  players: Array<{
    playerKey: string;
    playerName: string;
    score: number;
    depthMeters: number;
    isWinner: boolean;
  }>;
}): Promise<void> {
  try {
    const now = new Date().toISOString();
    const db = await getSqliteDb();
    if (db) {
      const tx = db.transaction(() => {
        for (const p of params.players) {
          const existing = db
            .prepare('SELECT * FROM player_stats WHERE player_key = ?')
            .get(p.playerKey) as Record<string, unknown> | undefined;
          if (!existing) {
            db.prepare(
              `INSERT INTO player_stats (
                player_key, player_name, games_played, games_won,
                total_score, total_depth_meters, best_match_score, updated_at
              ) VALUES (?, ?, 1, ?, ?, ?, ?, ?)`
            ).run(
              p.playerKey,
              p.playerName,
              p.isWinner ? 1 : 0,
              p.score,
              p.depthMeters,
              p.score,
              now
            );
          } else {
            const prevBestMatch = Number(existing.best_match_score || 0);
            db.prepare(
              `UPDATE player_stats
               SET player_name = ?,
                   games_played = games_played + 1,
                   games_won = games_won + ?,
                   total_score = total_score + ?,
                   total_depth_meters = total_depth_meters + ?,
                   best_match_score = ?,
                   updated_at = ?
               WHERE player_key = ?`
            ).run(
              p.playerName,
              p.isWinner ? 1 : 0,
              p.score,
              p.depthMeters,
              Math.max(prevBestMatch, p.score),
              now,
              p.playerKey
            );
          }
        }
        const winner = params.players.find((p) => p.isWinner) ?? params.players[0];
        if (winner) {
          db.prepare(
            `INSERT INTO match_history (
              room_code, winner_name, winner_score, winner_depth,
              player_count, total_rounds, difficulty, finished_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            params.roomCode,
            winner.playerName,
            winner.score,
            winner.depthMeters,
            params.players.length,
            params.totalRounds,
            params.difficulty,
            now
          );
        }
      });
      tx();
      return;
    }

    for (const p of params.players) {
      const existing = await getPlayerStatsAsync(p.playerKey);
      const updated: PlayerStatsRecord = existing ?? {
        playerKey: p.playerKey,
        playerName: p.playerName,
        gamesPlayed: 0,
        gamesWon: 0,
        totalScore: 0,
        totalDepthMeters: 0,
        bestMatchScore: 0,
        bestSingleWord: '',
        bestSingleWordPoints: 0,
        correctWords: 0,
        wrongAttempts: 0,
        krillionHits: 0,
        updatedAt: now,
      };
      updated.playerName = p.playerName;
      updated.gamesPlayed += 1;
      if (p.isWinner) updated.gamesWon += 1;
      updated.totalScore += p.score;
      updated.totalDepthMeters += p.depthMeters;
      updated.bestMatchScore = Math.max(updated.bestMatchScore, p.score);
      updated.updatedAt = now;

      if (getKvRestConfig()) {
        await kvRestCommand(['HSET', 'kt:stats', p.playerKey, JSON.stringify(updated)]);
      } else if (getRedisUrl()) {
        await runRedis((c) => c.hset('kt:stats', p.playerKey, JSON.stringify(updated)));
      } else {
        const store = loadFallbackStore();
        store.stats[p.playerKey] = updated;
        saveFallbackStore(store);
      }
    }

    const winner = params.players.find((p) => p.isWinner) ?? params.players[0];
    if (winner) {
      const record: MatchHistoryRecord = {
        id: Date.now(),
        roomCode: params.roomCode,
        winnerName: winner.playerName,
        winnerScore: winner.score,
        winnerDepth: winner.depthMeters,
        playerCount: params.players.length,
        totalRounds: params.totalRounds,
        difficulty: params.difficulty,
        finishedAt: now,
      };
      if (getKvRestConfig()) {
        await kvRestCommand(['LPUSH', 'kt:matches', JSON.stringify(record)]);
        await kvRestCommand(['LTRIM', 'kt:matches', 0, 29]);
      } else if (getRedisUrl()) {
        await runRedis(async (c) => {
          await c.lpush('kt:matches', JSON.stringify(record));
          await c.ltrim('kt:matches', 0, 29);
        });
      } else {
        const store = loadFallbackStore();
        store.matches = [record, ...store.matches].slice(0, 30);
        saveFallbackStore(store);
      }
    }
  } catch {
    // Never interrupt match finish
  }
}

export async function getPlayerStatsAsync(playerKey: string): Promise<PlayerStatsRecord | null> {
  const db = await getSqliteDb();
  if (db) {
    const row = db
      .prepare('SELECT * FROM player_stats WHERE player_key = ?')
      .get(playerKey) as Record<string, unknown> | undefined;
    return row ? mapStatsRow(row) : null;
  }
  if (getKvRestConfig()) {
    const raw = await kvRestCommand<string>(['HGET', 'kt:stats', playerKey]);
    return raw ? (JSON.parse(raw) as PlayerStatsRecord) : null;
  }
  if (getRedisUrl()) {
    const raw = await runRedis((c) => c.hget('kt:stats', playerKey));
    return raw ? (JSON.parse(raw) as PlayerStatsRecord) : null;
  }
  const store = loadFallbackStore();
  return store.stats[playerKey] ?? null;
}

export async function getLeaderboardAsync(limit = 20): Promise<PlayerStatsRecord[]> {
  const db = await getSqliteDb();
  if (db) {
    const rows = db
      .prepare(
        `SELECT * FROM player_stats
         WHERE correct_words > 0 OR games_played > 0
         ORDER BY best_match_score DESC, total_depth_meters DESC
         LIMIT ?`
      )
      .all(limit) as Record<string, unknown>[];
    return rows.map(mapStatsRow);
  }
  if (getKvRestConfig()) {
    const rawAll = await kvRestCommand<string[]>(['HVALS', 'kt:stats']);
    return sortLeaderboard(rawAll, limit);
  }
  if (getRedisUrl()) {
    const rawAll = await runRedis((c) => c.hvals('kt:stats'));
    return sortLeaderboard(rawAll, limit);
  }
  const store = loadFallbackStore();
  return Object.values(store.stats)
    .filter((s) => s.correctWords > 0 || s.gamesPlayed > 0)
    .sort((a, b) => b.bestMatchScore - a.bestMatchScore || b.totalDepthMeters - a.totalDepthMeters)
    .slice(0, limit);
}

function sortLeaderboard(rawAll: string[] | null, limit: number): PlayerStatsRecord[] {
  return (Array.isArray(rawAll) ? rawAll : [])
    .map((s) => {
      try {
        return JSON.parse(s) as PlayerStatsRecord;
      } catch {
        return null;
      }
    })
    .filter((s): s is PlayerStatsRecord => Boolean(s) && (s!.correctWords > 0 || s!.gamesPlayed > 0))
    .sort((a, b) => b.bestMatchScore - a.bestMatchScore || b.totalDepthMeters - a.totalDepthMeters)
    .slice(0, limit);
}

export async function getRecentMatchesAsync(limit = 15): Promise<MatchHistoryRecord[]> {
  const db = await getSqliteDb();
  if (db) {
    const rows = db
      .prepare('SELECT * FROM match_history ORDER BY id DESC LIMIT ?')
      .all(limit) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: Number(r.id),
      roomCode: String(r.room_code),
      winnerName: String(r.winner_name),
      winnerScore: Number(r.winner_score),
      winnerDepth: Number(r.winner_depth),
      playerCount: Number(r.player_count),
      totalRounds: Number(r.total_rounds),
      difficulty: String(r.difficulty) as Difficulty,
      finishedAt: String(r.finished_at),
    }));
  }
  if (getKvRestConfig()) {
    const rawList = await kvRestCommand<string[]>(['LRANGE', 'kt:matches', 0, limit - 1]);
    return (Array.isArray(rawList) ? rawList : []).map((s) => JSON.parse(s) as MatchHistoryRecord);
  }
  if (getRedisUrl()) {
    const rawList = await runRedis((c) => c.lrange('kt:matches', 0, limit - 1));
    return (Array.isArray(rawList) ? rawList : []).map((s) => JSON.parse(s) as MatchHistoryRecord);
  }
  const store = loadFallbackStore();
  return store.matches.slice(0, limit);
}

export async function clearPlayerBestWordAsync(playerKey: string): Promise<boolean> {
  const key = playerKey.trim();
  if (!key) return false;
  const db = await getSqliteDb();
  if (db) {
    const res = db
      .prepare('UPDATE player_stats SET best_single_word = ?, best_single_word_points = 0 WHERE player_key = ?')
      .run('', key);
    return Number(res.changes) > 0;
  }
  if (getKvRestConfig()) {
    const raw = await kvRestCommand<string>(['HGET', 'kt:stats', key]);
    if (!raw) return false;
    const rec = JSON.parse(raw) as PlayerStatsRecord;
    rec.bestSingleWord = '';
    rec.bestSingleWordPoints = 0;
    await kvRestCommand(['HSET', 'kt:stats', key, JSON.stringify(rec)]);
    return true;
  }
  if (getRedisUrl()) {
    const raw = await runRedis((c) => c.hget('kt:stats', key));
    if (!raw) return false;
    const rec = JSON.parse(raw) as PlayerStatsRecord;
    rec.bestSingleWord = '';
    rec.bestSingleWordPoints = 0;
    await runRedis((c) => c.hset('kt:stats', key, JSON.stringify(rec)));
    return true;
  }
  const store = loadFallbackStore();
  if (!store.stats[key]) return false;
  store.stats[key].bestSingleWord = '';
  store.stats[key].bestSingleWordPoints = 0;
  saveFallbackStore(store);
  return true;
}

export async function deletePlayerStatsAsync(playerKey: string): Promise<void> {
  const key = playerKey.trim();
  if (!key) return;
  const db = await getSqliteDb();
  if (db) {
    db.prepare('DELETE FROM player_stats WHERE player_key = ?').run(key);
    return;
  }
  if (getKvRestConfig()) {
    await kvRestCommand(['HDEL', 'kt:stats', key]);
    return;
  }
  if (getRedisUrl()) {
    await runRedis((c) => c.hdel('kt:stats', key));
    return;
  }
  const store = loadFallbackStore();
  delete store.stats[key];
  saveFallbackStore(store);
}

export async function deleteMatchHistoryAsync(id: number): Promise<void> {
  if (!Number.isFinite(id)) return;
  const db = await getSqliteDb();
  if (db) {
    db.prepare('DELETE FROM match_history WHERE id = ?').run(id);
    return;
  }
  if (getKvRestConfig()) {
    const rawList = await kvRestCommand<string[]>(['LRANGE', 'kt:matches', 0, 199]);
    const items = Array.isArray(rawList) ? rawList : [];
    const target = items.find((s) => {
      try {
        return Number((JSON.parse(s) as MatchHistoryRecord).id) === id;
      } catch {
        return false;
      }
    });
    if (target) {
      await kvRestCommand(['LREM', 'kt:matches', 1, target]);
    }
    return;
  }
  if (getRedisUrl()) {
    const rawList = await runRedis((c) => c.lrange('kt:matches', 0, 199));
    const items = Array.isArray(rawList) ? rawList : [];
    const target = items.find((s) => {
      try {
        return Number((JSON.parse(s) as MatchHistoryRecord).id) === id;
      } catch {
        return false;
      }
    });
    if (target) {
      await runRedis((c) => c.lrem('kt:matches', 1, target));
    }
    return;
  }
  const store = loadFallbackStore();
  store.matches = store.matches.filter((m) => m.id !== id);
  saveFallbackStore(store);
}

export async function listSavedPresetsAsync(): Promise<SavedPresetRecord[]> {
  const db = await getSqliteDb();
  if (db) {
    const rows = db
      .prepare('SELECT * FROM saved_presets ORDER BY id DESC LIMIT 20')
      .all() as Record<string, unknown>[];
    return rows.map((r) => ({
      id: Number(r.id),
      name: String(r.name),
      settings: JSON.parse(String(r.settings_json)) as RoomSettings,
      createdAt: String(r.created_at),
    }));
  }
  if (getKvRestConfig()) {
    const raw = await kvRestCommand<string[]>(['HVALS', 'kt:presets']);
    return (Array.isArray(raw) ? raw : [])
      .map((s) => JSON.parse(s) as SavedPresetRecord)
      .sort((a, b) => b.id - a.id)
      .slice(0, 20);
  }
  if (getRedisUrl()) {
    const raw = await runRedis((c) => c.hvals('kt:presets'));
    return (Array.isArray(raw) ? raw : [])
      .map((s) => JSON.parse(s) as SavedPresetRecord)
      .sort((a, b) => b.id - a.id)
      .slice(0, 20);
  }
  const store = loadFallbackStore();
  return [...store.presets].sort((a, b) => b.id - a.id).slice(0, 20);
}

export async function savePresetAsync(
  name: string,
  settings: RoomSettings
): Promise<SavedPresetRecord> {
  const now = new Date().toISOString();
  const db = await getSqliteDb();
  if (db) {
    const res = db
      .prepare('INSERT INTO saved_presets (name, settings_json, created_at) VALUES (?, ?, ?)')
      .run(name.trim().slice(0, 48), JSON.stringify(settings), now);
    return {
      id: Number(res.lastInsertRowid),
      name: name.trim().slice(0, 48),
      settings,
      createdAt: now,
    };
  }
  const preset: SavedPresetRecord = {
    id: Date.now(),
    name: name.trim().slice(0, 48),
    settings,
    createdAt: now,
  };
  if (getKvRestConfig()) {
    await kvRestCommand(['HSET', 'kt:presets', String(preset.id), JSON.stringify(preset)]);
    return preset;
  }
  if (getRedisUrl()) {
    await runRedis((c) => c.hset('kt:presets', String(preset.id), JSON.stringify(preset)));
    return preset;
  }
  const store = loadFallbackStore();
  store.presets.push(preset);
  saveFallbackStore(store);
  return preset;
}

export async function deletePresetAsync(id: number): Promise<void> {
  const db = await getSqliteDb();
  if (db) {
    db.prepare('DELETE FROM saved_presets WHERE id = ?').run(id);
    return;
  }
  if (getKvRestConfig()) {
    await kvRestCommand(['HDEL', 'kt:presets', String(id)]);
    return;
  }
  if (getRedisUrl()) {
    await runRedis((c) => c.hdel('kt:presets', String(id)));
    return;
  }
  const store = loadFallbackStore();
  store.presets = store.presets.filter((p) => p.id !== id);
  saveFallbackStore(store);
}

export function getStorageModeLabel(): string {
  if (getKvRestConfig()) return 'kv-rest';
  if (getRedisUrl()) return 'redis-url';
  if (!isServerlessEnv()) return 'sqlite';
  return 'serverless-memory';
}

export function isEphemeralServerlessStorage(): boolean {
  return getStorageModeLabel() === 'serverless-memory';
}

// ==================== GENERIC PERSISTENT KV & HASH PRIMITIVES ====================
function normalizeHGetAllResult(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw) return out;
  if (Array.isArray(raw)) {
    for (let i = 0; i + 1 < raw.length; i += 2) {
      out[String(raw[i])] = String(raw[i + 1]);
    }
    return out;
  }
  if (typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (v !== undefined && v !== null) {
        out[k] = String(v);
      }
    }
  }
  return out;
}

export async function kvGet(key: string): Promise<string | null> {
  if (getKvRestConfig()) {
    const raw = await kvRestCommand<string>(['GET', key]);
    return typeof raw === 'string' ? raw : null;
  }
  if (getRedisUrl()) {
    const raw = await runRedis((c) => c.get(key));
    return typeof raw === 'string' ? raw : null;
  }
  const db = await getSqliteDb();
  if (db) {
    const row = db
      .prepare('SELECT v, expires_at FROM kt_kv WHERE k = ?')
      .get(key) as { v?: string; expires_at?: number | null } | undefined;
    if (!row || typeof row.v !== 'string') return null;
    if (typeof row.expires_at === 'number' && row.expires_at > 0 && row.expires_at <= Date.now()) {
      db.prepare('DELETE FROM kt_kv WHERE k = ?').run(key);
      return null;
    }
    return row.v;
  }
  const store = loadFallbackStore();
  const entry = store.kv?.[key];
  if (!entry) return null;
  if (typeof entry.exp === 'number' && entry.exp > 0 && entry.exp <= Date.now()) {
    if (store.kv) delete store.kv[key];
    saveFallbackStore(store);
    return null;
  }
  return entry.v;
}

export async function kvSet(key: string, value: string, ttlSec?: number): Promise<void> {
  const safeTtl =
    typeof ttlSec === 'number' && Number.isFinite(ttlSec) && ttlSec > 0
      ? Math.max(1, Math.floor(ttlSec))
      : undefined;

  if (getKvRestConfig()) {
    if (safeTtl) {
      await kvRestCommand(['SET', key, value, 'EX', safeTtl]);
    } else {
      await kvRestCommand(['SET', key, value]);
    }
    return;
  }
  if (getRedisUrl()) {
    await runRedis(async (c) => {
      if (safeTtl) {
        await c.set(key, value, 'EX', safeTtl);
      } else {
        await c.set(key, value);
      }
    });
    return;
  }
  const db = await getSqliteDb();
  if (db) {
    const exp = safeTtl ? Date.now() + safeTtl * 1000 : null;
    db.prepare(
      `INSERT INTO kt_kv (k, v, expires_at) VALUES (?, ?, ?)
       ON CONFLICT(k) DO UPDATE SET v = excluded.v, expires_at = excluded.expires_at`
    ).run(key, value, exp);
    return;
  }
  const store = loadFallbackStore();
  store.kv = store.kv ?? {};
  store.kv[key] = safeTtl ? { v: value, exp: Date.now() + safeTtl * 1000 } : { v: value };
  saveFallbackStore(store);
}

export async function kvDel(key: string): Promise<void> {
  if (getKvRestConfig()) {
    await kvRestCommand(['DEL', key]);
    return;
  }
  if (getRedisUrl()) {
    await runRedis((c) => c.del(key));
    return;
  }
  const db = await getSqliteDb();
  if (db) {
    db.prepare('DELETE FROM kt_kv WHERE k = ?').run(key);
    db.prepare('DELETE FROM kt_hash WHERE hk = ?').run(key);
    return;
  }
  const store = loadFallbackStore();
  let changed = false;
  if (store.kv && key in store.kv) {
    delete store.kv[key];
    changed = true;
  }
  if (store.hashes && key in store.hashes) {
    delete store.hashes[key];
    changed = true;
  }
  if (changed) {
    saveFallbackStore(store);
  }
}

export async function kvHGet(hashKey: string, field: string): Promise<string | null> {
  if (getKvRestConfig()) {
    const raw = await kvRestCommand<string>(['HGET', hashKey, field]);
    return typeof raw === 'string' ? raw : null;
  }
  if (getRedisUrl()) {
    const raw = await runRedis((c) => c.hget(hashKey, field));
    return typeof raw === 'string' ? raw : null;
  }
  const db = await getSqliteDb();
  if (db) {
    const row = db
      .prepare('SELECT v FROM kt_hash WHERE hk = ? AND f = ?')
      .get(hashKey, field) as { v?: string } | undefined;
    return typeof row?.v === 'string' ? row.v : null;
  }
  const store = loadFallbackStore();
  const val = store.hashes?.[hashKey]?.[field];
  return typeof val === 'string' ? val : null;
}

export async function kvHSet(hashKey: string, field: string, value: string): Promise<void> {
  if (getKvRestConfig()) {
    await kvRestCommand(['HSET', hashKey, field, value]);
    return;
  }
  if (getRedisUrl()) {
    await runRedis((c) => c.hset(hashKey, field, value));
    return;
  }
  const db = await getSqliteDb();
  if (db) {
    db.prepare(
      `INSERT INTO kt_hash (hk, f, v) VALUES (?, ?, ?)
       ON CONFLICT(hk, f) DO UPDATE SET v = excluded.v`
    ).run(hashKey, field, value);
    return;
  }
  const store = loadFallbackStore();
  store.hashes = store.hashes ?? {};
  store.hashes[hashKey] = store.hashes[hashKey] ?? {};
  store.hashes[hashKey][field] = value;
  saveFallbackStore(store);
}

export async function kvHSetNX(hashKey: string, field: string, value: string): Promise<boolean> {
  if (getKvRestConfig()) {
    const res = await kvRestCommand<number>(['HSETNX', hashKey, field, value]);
    return Number(res) === 1;
  }
  if (getRedisUrl()) {
    const res = await runRedis((c) => c.hsetnx(hashKey, field, value));
    return Number(res) === 1;
  }
  const db = await getSqliteDb();
  if (db) {
    const res = db
      .prepare('INSERT OR IGNORE INTO kt_hash (hk, f, v) VALUES (?, ?, ?)')
      .run(hashKey, field, value);
    return Number(res.changes ?? 0) === 1;
  }
  const store = loadFallbackStore();
  store.hashes = store.hashes ?? {};
  store.hashes[hashKey] = store.hashes[hashKey] ?? {};
  if (Object.prototype.hasOwnProperty.call(store.hashes[hashKey], field)) {
    return false;
  }
  store.hashes[hashKey][field] = value;
  saveFallbackStore(store);
  return true;
}

export async function kvHDel(hashKey: string, field: string): Promise<void> {
  if (getKvRestConfig()) {
    await kvRestCommand(['HDEL', hashKey, field]);
    return;
  }
  if (getRedisUrl()) {
    await runRedis((c) => c.hdel(hashKey, field));
    return;
  }
  const db = await getSqliteDb();
  if (db) {
    db.prepare('DELETE FROM kt_hash WHERE hk = ? AND f = ?').run(hashKey, field);
    return;
  }
  const store = loadFallbackStore();
  if (store.hashes?.[hashKey]) {
    delete store.hashes[hashKey][field];
    saveFallbackStore(store);
  }
}

export async function kvHGetAll(hashKey: string): Promise<Record<string, string>> {
  if (getKvRestConfig()) {
    const raw = await kvRestCommand<unknown>(['HGETALL', hashKey]);
    return normalizeHGetAllResult(raw);
  }
  if (getRedisUrl()) {
    const raw = await runRedis((c) => c.hgetall(hashKey));
    return normalizeHGetAllResult(raw);
  }
  const db = await getSqliteDb();
  if (db) {
    const rows = db
      .prepare('SELECT f, v FROM kt_hash WHERE hk = ?')
      .all(hashKey) as Array<{ f: string; v: string }>;
    const out: Record<string, string> = {};
    for (const r of rows) {
      out[String(r.f)] = String(r.v);
    }
    return out;
  }
  const store = loadFallbackStore();
  return { ...(store.hashes?.[hashKey] ?? {}) };
}

function mapStatsRow(r: Record<string, unknown>): PlayerStatsRecord {
  return {
    playerKey: String(r.player_key),
    playerName: String(r.player_name),
    gamesPlayed: Number(r.games_played),
    gamesWon: Number(r.games_won),
    totalScore: Number(r.total_score),
    totalDepthMeters: Number(r.total_depth_meters),
    bestMatchScore: Number(r.best_match_score),
    bestSingleWord: String(r.best_single_word),
    bestSingleWordPoints: Number(r.best_single_word_points),
    correctWords: Number(r.correct_words),
    wrongAttempts: Number(r.wrong_attempts),
    krillionHits: Number(r.krillion_hits),
    updatedAt: String(r.updated_at),
  };
}

import fs from 'fs';
import path from 'path';
import type {
  Difficulty,
  MatchHistoryRecord,
  PlayerStatsRecord,
  RoomSettings,
  SavedPresetRecord,
} from '../src/shared/types.ts';

// Helper to detect Vercel / serverless environment
const IS_SERVERLESS = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NOW_REGION
);

// Upstash Redis / Vercel KV REST configuration (supports both naming conventions)
const KV_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const KV_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const HAS_KV = Boolean(KV_URL && KV_TOKEN);

async function kvCommand<T = unknown>(args: (string | number)[]): Promise<T | null> {
  if (!HAS_KV) return null;
  try {
    const res = await fetch(KV_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${KV_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: T };
    return data.result ?? null;
  } catch {
    return null;
  }
}

// Local SQLite lazy handle (only used on persistent Node servers, NEVER on Vercel)
type SqliteDb = {
  prepare: (sql: string) => {
    get: (...args: unknown[]) => unknown;
    all: (...args: unknown[]) => unknown[];
    run: (...args: unknown[]) => { lastInsertRowid?: number | bigint };
  };
  exec: (sql: string) => void;
  pragma: (sql: string) => void;
  transaction: <T>(fn: () => T) => () => T;
};

let sqlitePromise: Promise<SqliteDb | null> | null = null;

async function getSqliteDb(): Promise<SqliteDb | null> {
  if (IS_SERVERLESS) return null;
  if (!sqlitePromise) {
    sqlitePromise = (async () => {
      try {
        const mod = await import('better-sqlite3');
        const Database = mod.default;
        const dataDir = path.resolve(process.cwd(), 'data');
        if (!fs.existsSync(dataDir)) {
          fs.mkdirSync(dataDir, { recursive: true });
        }
        const db = new Database(path.join(dataDir, 'krilltiefe.db')) as unknown as SqliteDb;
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
            updated_at INTEGER NOT NULL
          );
        `);
        return db;
      } catch {
        return null;
      }
    })();
  }
  return sqlitePromise;
}

// In-memory / /tmp JSON fallback for serverless without KV
interface FallbackStoreData {
  rooms: Record<string, string>;
  stats: Record<string, PlayerStatsRecord>;
  matches: MatchHistoryRecord[];
  presets: SavedPresetRecord[];
  nextId: number;
}

const TMP_STORE_FILE = '/tmp/krilltiefe_store.json';
let memoryStore: FallbackStoreData | null = null;

function loadFallbackStore(): FallbackStoreData {
  if (memoryStore) return memoryStore;
  try {
    if (fs.existsSync(TMP_STORE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(TMP_STORE_FILE, 'utf8')) as FallbackStoreData;
      memoryStore = parsed;
      return memoryStore;
    }
  } catch {}
  memoryStore = { rooms: {}, stats: {}, matches: [], presets: [], nextId: 1 };
  return memoryStore;
}

function saveFallbackStore(data: FallbackStoreData): void {
  memoryStore = data;
  try {
    fs.writeFileSync(TMP_STORE_FILE, JSON.stringify(data), 'utf8');
  } catch {}
}

// ==================== ROOM PERSISTENCE (SQLite / KV / /tmp fallback) ====================
const ROOM_TTL_SEC = 60 * 60 * 6; // 6 hours

export async function saveRoomStateJson(code: string, json: string): Promise<void> {
  if (HAS_KV) {
    await kvCommand(['SET', `kt:room:${code}`, json, 'EX', ROOM_TTL_SEC]);
    await kvCommand(['SADD', 'kt:rooms:index', code]);
    return;
  }
  const db = await getSqliteDb();
  if (db) {
    db.prepare(
      `INSERT INTO rooms (code, state_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(code) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at`
    ).run(code, json, Date.now());
    return;
  }
  const store = loadFallbackStore();
  store.rooms[code] = json;
  saveFallbackStore(store);
}

export async function loadRoomStateJson(code: string): Promise<string | null> {
  if (HAS_KV) {
    return await kvCommand<string>(['GET', `kt:room:${code}`]);
  }
  const db = await getSqliteDb();
  if (db) {
    const row = db
      .prepare('SELECT state_json FROM rooms WHERE code = ?')
      .get(code) as { state_json?: string } | undefined;
    return row?.state_json ?? null;
  }
  const store = loadFallbackStore();
  return store.rooms[code] ?? null;
}

export async function deleteRoomStateJson(code: string): Promise<void> {
  if (HAS_KV) {
    await kvCommand(['DEL', `kt:room:${code}`]);
    await kvCommand(['SREM', 'kt:rooms:index', code]);
    return;
  }
  const db = await getSqliteDb();
  if (db) {
    db.prepare('DELETE FROM rooms WHERE code = ?').run(code);
    return;
  }
  const store = loadFallbackStore();
  delete store.rooms[code];
  saveFallbackStore(store);
}

export async function listStoredRoomCodes(): Promise<string[]> {
  if (HAS_KV) {
    const res = await kvCommand<string[]>(['SMEMBERS', 'kt:rooms:index']);
    return Array.isArray(res) ? res : [];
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

// ==================== STATS, LEADERBOARD, MATCHES & PRESETS ====================
export async function recordWordAttemptStatAsync(
  playerKey: string,
  playerName: string,
  accepted: boolean,
  word: string,
  points: number,
  isKrillion: boolean
): Promise<void> {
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
    const newBestWord = accepted && points >= prevBestPts ? word : String(existing.best_single_word || '');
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

  // KV or Fallback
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

  if (HAS_KV) {
    await kvCommand(['HSET', 'kt:stats', playerKey, JSON.stringify(updated)]);
  } else {
    const store = loadFallbackStore();
    store.stats[playerKey] = updated;
    saveFallbackStore(store);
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

    if (HAS_KV) {
      await kvCommand(['HSET', 'kt:stats', p.playerKey, JSON.stringify(updated)]);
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
    if (HAS_KV) {
      await kvCommand(['LPUSH', 'kt:matches', JSON.stringify(record)]);
      await kvCommand(['LTRIM', 'kt:matches', 0, 29]);
    } else {
      const store = loadFallbackStore();
      store.matches = [record, ...store.matches].slice(0, 30);
      saveFallbackStore(store);
    }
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
  if (HAS_KV) {
    const raw = await kvCommand<string>(['HGET', 'kt:stats', playerKey]);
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
  if (HAS_KV) {
    const rawAll = await kvCommand<string[]>(['HVALS', 'kt:stats']);
    const list = (Array.isArray(rawAll) ? rawAll : [])
      .map((s) => JSON.parse(s) as PlayerStatsRecord)
      .filter((s) => s.correctWords > 0 || s.gamesPlayed > 0)
      .sort((a, b) => b.bestMatchScore - a.bestMatchScore || b.totalDepthMeters - a.totalDepthMeters);
    return list.slice(0, limit);
  }
  const store = loadFallbackStore();
  return Object.values(store.stats)
    .filter((s) => s.correctWords > 0 || s.gamesPlayed > 0)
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
  if (HAS_KV) {
    const rawList = await kvCommand<string[]>(['LRANGE', 'kt:matches', 0, limit - 1]);
    return (Array.isArray(rawList) ? rawList : []).map((s) => JSON.parse(s) as MatchHistoryRecord);
  }
  const store = loadFallbackStore();
  return store.matches.slice(0, limit);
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
  if (HAS_KV) {
    const raw = await kvCommand<string[]>(['HVALS', 'kt:presets']);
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
  if (HAS_KV) {
    await kvCommand(['HSET', 'kt:presets', String(preset.id), JSON.stringify(preset)]);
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
  if (HAS_KV) {
    await kvCommand(['HDEL', 'kt:presets', String(id)]);
    return;
  }
  const store = loadFallbackStore();
  store.presets = store.presets.filter((p) => p.id !== id);
  saveFallbackStore(store);
}

export function getStorageModeLabel(): string {
  if (HAS_KV) return 'kv-redis';
  if (!IS_SERVERLESS) return 'sqlite';
  return 'serverless-memory';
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

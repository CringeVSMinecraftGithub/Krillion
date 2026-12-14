import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import type {
  Difficulty,
  MatchHistoryRecord,
  PlayerStatsRecord,
  RoomSettings,
  SavedPresetRecord,
} from '../src/shared/types.ts';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'krilltiefe.db');
const db = new Database(dbPath);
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
`);

export function recordWordAttemptStat(
  playerKey: string,
  playerName: string,
  accepted: boolean,
  word: string,
  points: number,
  isKrillion: boolean
): void {
  const now = new Date().toISOString();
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
}

export function recordMatchCompletion(params: {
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
}): void {
  const now = new Date().toISOString();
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
}

export function getPlayerStats(playerKey: string): PlayerStatsRecord | null {
  const row = db
    .prepare('SELECT * FROM player_stats WHERE player_key = ?')
    .get(playerKey) as Record<string, unknown> | undefined;
  if (!row) return null;
  return mapStatsRow(row);
}

export function getLeaderboard(limit = 20): PlayerStatsRecord[] {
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

export function getRecentMatches(limit = 15): MatchHistoryRecord[] {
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

export function listSavedPresets(): SavedPresetRecord[] {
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

export function savePreset(name: string, settings: RoomSettings): SavedPresetRecord {
  const now = new Date().toISOString();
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

export function deletePreset(id: number): void {
  db.prepare('DELETE FROM saved_presets WHERE id = ?').run(id);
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

import { customAlphabet } from 'nanoid';
import {
  DEFAULT_ROOM_SETTINGS,
  JOKER_CATALOG,
  MAX_JOKERS_PER_PLAYER,
  MAX_PLAYER_LIVES,
  MIN_PLAYER_LIVES,
  MIN_TURN_AFTER_PENALTY_MS,
  POINT_STEAL_POINTS,
  TIME_PRESSURE_PENALTY_MS,
  type JokerType,
  type PlayerJoker,
  type RarityTier,
  type TeamId,
  type TeamState,
} from '../src/shared/types.ts';
import { TEAM_META } from '../src/shared/progression.ts';

const generateJokerId = customAlphabet('abcdefghjkmnpqrstuvwxyz23456789', 8);

export {
  MAX_PLAYER_LIVES,
  MIN_PLAYER_LIVES,
  MIN_TURN_AFTER_PENALTY_MS,
  POINT_STEAL_POINTS,
  TIME_PRESSURE_PENALTY_MS,
};

export const EXTRA_TIME_JOKER_MS = 5000;
export const MAX_TURN_REMAINING_MS = 35000;

export function sanitizeTypingText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\r\n\t<>]/g, '')
    .slice(0, 48);
}

export function normalizeTargetDepthMeters(raw: unknown, fallback = DEFAULT_ROOM_SETTINGS.targetDepthMeters): number {
  const num = Number(raw ?? fallback);
  if (!Number.isFinite(num)) return fallback;
  if (num <= 0) return 0;
  return Math.max(1000, Math.min(100000, Math.round(num / 500) * 500));
}

export function getUnreadyLobbyPlayers<T extends { isHost: boolean; isReady: boolean; name: string }>(
  players: Iterable<T>
): T[] {
  const unready: T[] = [];
  for (const p of players) {
    if (!p.isHost && !p.isReady) {
      unready.push(p);
    }
  }
  return unready;
}

export function formatNotReadyError(unready: Array<{ name: string }>): string {
  if (unready.length === 0) return '';
  if (unready.length === 1) {
    return `${unready[0].name} ist noch nicht bereit.`;
  }
  const names = unready.slice(0, 3).map((p) => p.name).join(', ');
  const suffix = unready.length > 3 ? ` (+${unready.length - 3})` : '';
  return `Noch nicht alle bereit: ${names}${suffix}.`;
}

const JOKER_WEIGHTS: Array<{ type: JokerType; weight: number }> = [
  { type: 'skip_pass', weight: 14 },
  { type: 'hot_potato', weight: 11 },
  { type: 'extra_time', weight: 15 },
  { type: 'double_points', weight: 13 },
  { type: 'double_turn', weight: 12 },
  { type: 'time_pressure', weight: 12 },
  { type: 'safe_round', weight: 10 },
  { type: 'swap_prompt', weight: 10 },
  { type: 'reverse_order', weight: 9 },
  { type: 'point_steal', weight: 9 },
  { type: 'extra_life', weight: 8 },
];

export function rollRandomJokerType(options: {
  allowDoubleTurn: boolean;
  allowExtraLife: boolean;
  allowReverseOrder?: boolean;
  allowSafeRound?: boolean;
}): JokerType {
  const pool = JOKER_WEIGHTS.filter((entry) => {
    if (
      (entry.type === 'double_turn' ||
        entry.type === 'hot_potato' ||
        entry.type === 'time_pressure' ||
        entry.type === 'point_steal') &&
      !options.allowDoubleTurn
    ) {
      return false;
    }
    if (entry.type === 'reverse_order' && !options.allowReverseOrder) return false;
    if (entry.type === 'safe_round' && options.allowSafeRound === false) return false;
    if (entry.type === 'extra_life' && !options.allowExtraLife) return false;
    return true;
  });
  const totalWeight = pool.reduce((sum, entry) => sum + entry.weight, 0);
  if (totalWeight <= 0) return 'extra_time';
  let roll = Math.random() * totalWeight;
  for (const entry of pool) {
    roll -= entry.weight;
    if (roll <= 0) return entry.type;
  }
  return pool[pool.length - 1].type;
}

export function createJoker(type: JokerType, now = Date.now()): PlayerJoker {
  return {
    id: generateJokerId(),
    type,
    acquiredAt: now,
  };
}

export function maybeAwardJokerOnAcceptedWord(params: {
  enableJokers: boolean;
  currentJokers: PlayerJoker[];
  tier: RarityTier;
  lives: number;
  participantCount: number;
  teamMode?: boolean;
  now?: number;
}): PlayerJoker | null {
  if (!params.enableJokers) return null;
  if (params.currentJokers.length >= MAX_JOKERS_PER_PLAYER) return null;

  const chance =
    params.tier === 'krillion' ? 0.48 : params.tier === 'tiefsee' ? 0.38 : 0.28;
  if (Math.random() > chance) return null;

  const type = rollRandomJokerType({
    allowDoubleTurn: params.participantCount >= 2,
    allowExtraLife: params.lives < MAX_PLAYER_LIVES,
    allowReverseOrder: !params.teamMode && params.participantCount >= 3,
    allowSafeRound: !params.teamMode,
  });
  return createJoker(type, params.now);
}

export function maybeAwardJokerOnLifeLost(params: {
  enableJokers: boolean;
  currentJokers: PlayerJoker[];
  livesRemaining: number;
  participantCount: number;
  teamMode?: boolean;
  now?: number;
}): PlayerJoker | null {
  if (!params.enableJokers) return null;
  if (params.livesRemaining <= 0) return null;
  if (params.currentJokers.length >= MAX_JOKERS_PER_PLAYER) return null;

  if (Math.random() > 0.38) return null;

  const type = rollRandomJokerType({
    allowDoubleTurn: params.participantCount >= 2,
    allowExtraLife: params.livesRemaining < MAX_PLAYER_LIVES,
    allowReverseOrder: !params.teamMode && params.participantCount >= 3,
    allowSafeRound: !params.teamMode,
  });
  return createJoker(type, params.now);
}

export function createInitialTeams(startingLives: number): Record<TeamId, TeamState> {
  const safeLives = Math.max(MIN_PLAYER_LIVES, Math.min(MAX_PLAYER_LIVES, startingLives));
  return {
    A: {
      id: 'A',
      name: TEAM_META.A.name,
      color: TEAM_META.A.color,
      lives: safeLives,
      maxLives: safeLives,
      score: 0,
      depthMeters: 0,
      timeoutsRemaining: 1,
      extraTurnsOwed: 0,
      timePenaltyMs: 0,
      doublePointsActive: false,
    },
    B: {
      id: 'B',
      name: TEAM_META.B.name,
      color: TEAM_META.B.color,
      lives: safeLives,
      maxLives: safeLives,
      score: 0,
      depthMeters: 0,
      timeoutsRemaining: 1,
      extraTurnsOwed: 0,
      timePenaltyMs: 0,
      doublePointsActive: false,
    },
  };
}

export function pickBalancedTeam(
  players: Iterable<{ team?: TeamId; isSpectator?: boolean }>
): TeamId {
  let countA = 0;
  let countB = 0;
  for (const p of players) {
    if (p.isSpectator) continue;
    if (p.team === 'A') countA += 1;
    else if (p.team === 'B') countB += 1;
  }
  return countA <= countB ? 'A' : 'B';
}

export function autoBalanceUnassignedTeams(
  players: Iterable<{ team?: TeamId; isSpectator?: boolean }>
): void {
  const list = Array.from(players);
  let countA = 0;
  let countB = 0;
  for (const p of list) {
    if (p.isSpectator) continue;
    if (p.team === 'A') countA += 1;
    else if (p.team === 'B') countB += 1;
  }
  for (const p of list) {
    if (p.isSpectator) continue;
    if (p.team !== 'A' && p.team !== 'B') {
      if (countA <= countB) {
        p.team = 'A';
        countA += 1;
      } else {
        p.team = 'B';
        countB += 1;
      }
    }
  }
}

export function describeJokerUsage(
  playerName: string,
  jokerType: JokerType,
  targetPlayerName?: string,
  extra?: { stolenMeters?: number; appliedImmediately?: boolean }
): string {
  const label = JOKER_CATALOG[jokerType].label;
  switch (jokerType) {
    case 'skip_pass':
      return `${playerName} gibt mit „${label}“ weiter!`;
    case 'hot_potato':
      return targetPlayerName
        ? `${playerName} wirft ${targetPlayerName} die Heiße Kartoffel zu!`
        : `${playerName} wirft die Heiße Kartoffel weiter!`;
    case 'safe_round':
      return `${playerName} ist für diese Frage sicher!`;
    case 'extra_life':
      return `${playerName} holt sich +1 Leben!`;
    case 'double_turn':
      return targetPlayerName
        ? `${playerName} schickt ${targetPlayerName} in den Doppelzug (2× dran)!`
        : `${playerName} aktiviert einen Doppelzug!`;
    case 'extra_time':
      return `${playerName} holt sich +5 Sekunden!`;
    case 'time_pressure':
      return targetPlayerName
        ? extra?.appliedImmediately
          ? `${playerName} klaut ${targetPlayerName} sofort 3 Sekunden!`
          : `${playerName} gibt ${targetPlayerName} −3 Sek. für den nächsten Zug!`
        : `${playerName} macht Zeitdruck!`;
    case 'double_points':
      return `${playerName} aktiviert 2× Tiefe fürs nächste Wort!`;
    case 'swap_prompt':
      return `${playerName} tauscht die Frage aus!`;
    case 'reverse_order':
      return `${playerName} dreht die Reihenfolge um!`;
    case 'point_steal': {
      const meters = extra?.stolenMeters ?? POINT_STEAL_POINTS * 10;
      return targetPlayerName
        ? `${playerName} klaut ${targetPlayerName} ${meters.toLocaleString('de-DE')} m!`
        : `${playerName} aktiviert Tiefenraub!`;
    }
  }
}

export function sortPlayersForRanking<
  T extends { id: string; eliminated: boolean; isSpectator?: boolean; score: number }
>(players: T[], winnerId?: string): T[] {
  return [...players].sort((a, b) => {
    if (winnerId) {
      if (a.id === winnerId && b.id !== winnerId) return -1;
      if (b.id === winnerId && a.id !== winnerId) return 1;
    }
    const aSpec = Boolean(a.isSpectator);
    const bSpec = Boolean(b.isSpectator);
    if (aSpec !== bSpec) return aSpec ? 1 : -1;
    if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
    return b.score - a.score;
  });
}

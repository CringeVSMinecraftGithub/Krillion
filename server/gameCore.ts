import { customAlphabet } from 'nanoid';
import type {
  MyRoundSubmission,
  PlayerInfo,
  PublicRoomListing,
  RarityTier,
  RoomPhase,
  RoomSettings,
  RoomStatePayload,
  RoundStage,
  TurnEventNotice,
  TurnWordEntry,
  WordValidationResult,
} from '../src/shared/types.ts';
import { DEFAULT_ROOM_SETTINGS } from '../src/shared/types.ts';
import {
  getCategoryLabel,
  selectPromptsForMatch,
  validateWordForPrompt,
  type PromptDefinition,
} from './promptBank.ts';
import {
  deleteRoomStateJson,
  listStoredRoomCodes,
  loadRoomStateJson,
  recordMatchCompletionAsync,
  recordWordAttemptStatAsync,
  saveRoomStateJson,
} from './storage.ts';

const generateRoomCode = customAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 6);

export const PLAYER_COLORS = [
  '#00F5D4',
  '#FF2A85',
  '#FFB703',
  '#38BDF8',
  '#A78BFA',
  '#34D399',
  '#FB7185',
  '#60A5FA',
  '#FACC15',
  '#E879F9',
  '#4ADE80',
  '#F97316',
];

export interface SerializablePlayer {
  id: string;
  name: string;
  color: string;
  isHost: boolean;
  connected: boolean;
  isReady: boolean;
  lives: number;
  maxLives: number;
  eliminated: boolean;
  score: number;
  depthMeters: number;
  streak: number;
  roundStatus: 'wartend' | 'aktiv' | 'fertig' | 'ausgeschieden';
  wrongAttemptsThisRound: number;
  correctWordsTotal: number;
  krillionCount: number;
  lastWord?: { word: string; points: number; tier: RarityTier };
  bestSingleWord?: { word: string; points: number; tier: RarityTier };
  myAcceptedInPrompt: MyRoundSubmission[];
  lastSubmitAt: number;
  lastSeenAt: number;
}

export interface SerializableRoom {
  code: string;
  phase: RoomPhase;
  roundStage: RoundStage;
  finalCheckPendingIds: string[];
  settings: RoomSettings;
  players: Record<string, SerializablePlayer>;
  playerOrder: string[];
  promptIds: string[];
  customPromptList: PromptDefinition[];
  currentRound: number;
  activePlayerId: string | null;
  turnNumber: number;
  turnsOnCurrentPrompt: number;
  usedWordsInRound: TurnWordEntry[];
  lastTurnEvent?: TurnEventNotice;
  eventCounter: number;
  countdownEndsAt?: number;
  turnEndsAt?: number;
  pausedRemainingMs?: number;
  updatedAt: number;
}

export function sanitizeName(raw: string): string {
  return raw.replace(/[\r\n\t<>]/g, '').trim().slice(0, 22);
}

export function mergeRoomSettings(
  base: RoomSettings,
  patch: Partial<RoomSettings>
): RoomSettings {
  const minLen = Math.max(2, Math.min(12, Number(patch.minWordLength ?? base.minWordLength)));
  const maxLen = Math.max(minLen + 2, Math.min(35, Number(patch.maxWordLength ?? base.maxWordLength)));
  const turnSec = Math.max(4, Math.min(30, Number(patch.turnDurationSec ?? base.turnDurationSec)));
  const lives = Math.max(1, Math.min(5, Number(patch.startingLives ?? base.startingLives)));

  return {
    isPublic: patch.isPublic ?? base.isPublic,
    maxPlayers: Math.max(2, Math.min(12, Number(patch.maxPlayers ?? base.maxPlayers))),
    turnDurationSec: turnSec,
    startingLives: lives,
    turnsPerPrompt: Math.max(2, Math.min(20, Number(patch.turnsPerPrompt ?? base.turnsPerPrompt))),
    roundDurationSec: turnSec,
    totalRounds: Math.max(1, Math.min(20, Number(patch.totalRounds ?? base.totalRounds))),
    difficulty: patch.difficulty ?? base.difficulty,
    enabledCategories:
      Array.isArray(patch.enabledCategories) && patch.enabledCategories.length > 0
        ? patch.enabledCategories
        : base.enabledCategories,
    excludedCategories: Array.isArray(patch.excludedCategories)
      ? patch.excludedCategories
      : base.excludedCategories,
    promptOrder: patch.promptOrder ?? base.promptOrder,
    minWordLength: minLen,
    maxWordLength: maxLen,
    umlautPolicy: patch.umlautPolicy ?? base.umlautPolicy,
    wordComplexity: patch.wordComplexity ?? base.wordComplexity,
    requiredAnswersPerRound: 1,
    failureRule: patch.failureRule ?? base.failureRule,
    customWords: Array.isArray(patch.customWords)
      ? patch.customWords.map((w) => w.trim()).filter(Boolean).slice(0, 200)
      : base.customWords,
    customPrompts: Array.isArray(patch.customPrompts)
      ? patch.customPrompts.map((p) => p.trim()).filter(Boolean).slice(0, 30)
      : base.customPrompts,
  };
}

export async function createStoredRoom(
  playerName: string,
  playerToken: string,
  partialSettings?: Partial<RoomSettings>
): Promise<{ room: SerializableRoom; playerId: string }> {
  let code = generateRoomCode();
  for (let i = 0; i < 6; i++) {
    const exists = await loadRoomStateJson(code);
    if (!exists) break;
    code = generateRoomCode();
  }

  const settings = mergeRoomSettings(DEFAULT_ROOM_SETTINGS, partialSettings ?? {});
  const playerId = playerToken || generateRoomCode();
  const now = Date.now();

  const player: SerializablePlayer = {
    id: playerId,
    name: sanitizeName(playerName) || 'Spieler 1',
    color: PLAYER_COLORS[0],
    isHost: true,
    connected: true,
    isReady: true,
    lives: settings.startingLives,
    maxLives: settings.startingLives,
    eliminated: false,
    score: 0,
    depthMeters: 0,
    streak: 0,
    roundStatus: 'wartend',
    wrongAttemptsThisRound: 0,
    correctWordsTotal: 0,
    krillionCount: 0,
    myAcceptedInPrompt: [],
    lastSubmitAt: 0,
    lastSeenAt: now,
  };

  const room: SerializableRoom = {
    code,
    phase: 'LOBBY',
    roundStage: 'NORMAL',
    finalCheckPendingIds: [],
    settings,
    players: { [playerId]: player },
    playerOrder: [playerId],
    promptIds: [],
    customPromptList: [],
    currentRound: 0,
    activePlayerId: null,
    turnNumber: 0,
    turnsOnCurrentPrompt: 0,
    usedWordsInRound: [],
    eventCounter: 1,
    updatedAt: now,
  };

  await saveRoomStateJson(code, JSON.stringify(room));
  return { room, playerId };
}

export async function joinStoredRoom(
  roomCode: string,
  playerName: string,
  playerToken: string
): Promise<{ room?: SerializableRoom; error?: string }> {
  const code = roomCode.trim().toUpperCase();
  const raw = await loadRoomStateJson(code);
  if (!raw) {
    return { error: `Raum „${code}“ nicht gefunden.` };
  }
  const room = JSON.parse(raw) as SerializableRoom;
  await advanceTimersInRoom(room);

  const now = Date.now();
  const existing = room.players[playerToken];
  if (existing) {
    existing.connected = true;
    existing.lastSeenAt = now;
    const cleanName = sanitizeName(playerName);
    if (cleanName) existing.name = cleanName;
    room.updatedAt = now;
    await saveRoomStateJson(code, JSON.stringify(room));
    return { room };
  }

  if (Object.keys(room.players).length >= room.settings.maxPlayers) {
    return { error: 'Raum ist voll.' };
  }

  const usedColors = new Set(Object.values(room.players).map((p) => p.color));
  const color =
    PLAYER_COLORS.find((c) => !usedColors.has(c)) ??
    PLAYER_COLORS[room.playerOrder.length % PLAYER_COLORS.length];

  const isMidGame = room.phase !== 'LOBBY';
  const cleanName =
    sanitizeName(playerName) || `Spieler ${Object.keys(room.players).length + 1}`;

  room.players[playerToken] = {
    id: playerToken,
    name: cleanName,
    color,
    isHost: Object.keys(room.players).length === 0,
    connected: true,
    isReady: false,
    lives: room.settings.startingLives,
    maxLives: room.settings.startingLives,
    eliminated: isMidGame,
    score: 0,
    depthMeters: 0,
    streak: 0,
    roundStatus: isMidGame ? 'ausgeschieden' : 'wartend',
    wrongAttemptsThisRound: 0,
    correctWordsTotal: 0,
    krillionCount: 0,
    myAcceptedInPrompt: [],
    lastSubmitAt: 0,
    lastSeenAt: now,
  };
  if (!room.playerOrder.includes(playerToken)) {
    room.playerOrder.push(playerToken);
  }
  room.updatedAt = now;
  await saveRoomStateJson(code, JSON.stringify(room));
  return { room };
}

function getPromptPool(room: SerializableRoom): PromptDefinition[] {
  if (room.customPromptList.length > 0) return room.customPromptList;
  return selectPromptsForMatch({
    ...room.settings,
    totalRounds: Math.max(room.settings.totalRounds, 24),
  });
}

function getAlivePlayers(room: SerializableRoom): SerializablePlayer[] {
  return room.playerOrder
    .map((id) => room.players[id])
    .filter((p): p is SerializablePlayer => Boolean(p) && !p.eliminated);
}

function pickNextAliveId(room: SerializableRoom): string | null {
  const alive = getAlivePlayers(room);
  if (alive.length === 0) return null;
  if (!room.activePlayerId) return alive[0].id;
  const idx = room.playerOrder.indexOf(room.activePlayerId);
  for (let offset = 1; offset <= room.playerOrder.length; offset++) {
    const cid = room.playerOrder[(idx + offset) % room.playerOrder.length];
    const c = room.players[cid];
    if (c && !c.eliminated) return c.id;
  }
  return alive[0].id;
}

function getAliveOrderedIdsAfter(room: SerializableRoom, afterId: string): string[] {
  const total = room.playerOrder.length;
  if (total === 0) return [];
  const startIdx = Math.max(0, room.playerOrder.indexOf(afterId));
  const ids: string[] = [];
  for (let offset = 1; offset <= total; offset++) {
    const cid = room.playerOrder[(startIdx + offset) % total];
    const c = room.players[cid];
    if (c && !c.eliminated && cid !== afterId) {
      ids.push(cid);
    }
  }
  return ids;
}

function startTurnOnRoom(
  room: SerializableRoom,
  now = Date.now(),
  forcedNextId?: string
): void {
  room.roundStage = room.roundStage ?? 'NORMAL';
  room.finalCheckPendingIds = (room.finalCheckPendingIds ?? []).filter((id) => {
    const p = room.players[id];
    return Boolean(p) && !p.eliminated;
  });

  const alive = getAlivePlayers(room);
  const totalCount = Object.keys(room.players).length;
  if (
    room.roundStage !== 'FINAL_CHECK' &&
    (alive.length === 0 || (totalCount >= 2 && alive.length <= 1))
  ) {
    finishMatchSync(room);
    return;
  }

  const nextId =
    forcedNextId && room.players[forcedNextId] && !room.players[forcedNextId].eliminated
      ? forcedNextId
      : room.roundStage === 'FINAL_CHECK' && room.finalCheckPendingIds.length > 0
        ? room.finalCheckPendingIds[0]
        : pickNextAliveId(room);

  if (!nextId) {
    finishMatchSync(room);
    return;
  }

  room.activePlayerId = nextId;
  room.turnNumber += 1;
  room.phase = 'PLAYING';
  room.turnEndsAt = now + room.settings.turnDurationSec * 1000;
  room.pausedRemainingMs = undefined;

  for (const p of Object.values(room.players)) {
    if (p.eliminated) p.roundStatus = 'ausgeschieden';
    else if (p.id === nextId) {
      p.roundStatus = 'aktiv';
      p.wrongAttemptsThisRound = 0;
    } else {
      p.roundStatus = 'wartend';
    }
  }
  room.updatedAt = now;
}

function advancePromptOnRoom(room: SerializableRoom): boolean {
  if (room.currentRound >= room.settings.totalRounds) return false;
  room.currentRound += 1;
  room.turnsOnCurrentPrompt = 0;
  room.roundStage = 'NORMAL';
  room.finalCheckPendingIds = [];
  room.usedWordsInRound = [];
  for (const p of Object.values(room.players)) {
    p.myAcceptedInPrompt = [];
  }
  return true;
}

async function finishMatchAsync(room: SerializableRoom): Promise<void> {
  finishMatchSync(room);
  const sorted = Object.values(room.players).sort((a, b) => {
    if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
    return b.score - a.score;
  });
  const winner = sorted[0];
  if (sorted.length > 0 && room.turnNumber > 0) {
    await recordMatchCompletionAsync({
      roomCode: room.code,
      difficulty: room.settings.difficulty,
      totalRounds: room.currentRound,
      players: sorted.map((p) => ({
        playerKey: p.id,
        playerName: p.name,
        score: p.score,
        depthMeters: p.depthMeters,
        isWinner: p.id === winner?.id,
      })),
    });
  }
}

function finishMatchSync(room: SerializableRoom): void {
  room.phase = 'GAME_OVER';
  room.turnEndsAt = undefined;
  room.countdownEndsAt = undefined;
  room.pausedRemainingMs = undefined;
  room.activePlayerId = null;
  room.updatedAt = Date.now();
}

export async function advanceTimersInRoom(room: SerializableRoom): Promise<boolean> {
  const now = Date.now();
  let changed = false;

  if (room.phase === 'COUNTDOWN' && room.countdownEndsAt && now >= room.countdownEndsAt) {
    room.phase = 'PLAYING';
    room.countdownEndsAt = undefined;
    startTurnOnRoom(room, now);
    changed = true;
  }

  if (room.phase === 'PLAYING' && room.turnEndsAt && now >= room.turnEndsAt && room.activePlayerId) {
    room.roundStage = room.roundStage ?? 'NORMAL';
    room.finalCheckPendingIds = room.finalCheckPendingIds ?? [];

    const active = room.players[room.activePlayerId];
    if (active) {
      active.lives = Math.max(0, active.lives - 1);
      active.streak = 0;
      const isOut = active.lives <= 0;
      if (isOut) {
        active.eliminated = true;
        active.roundStatus = 'ausgeschieden';
      }
      room.lastTurnEvent = {
        id: room.eventCounter++,
        type: isOut ? 'eliminated' : 'life_lost',
        playerId: active.id,
        playerName: active.name,
      };
    }

    const totalCount = Object.keys(room.players).length;

    if (room.roundStage === 'NORMAL') {
      const pending = active ? getAliveOrderedIdsAfter(room, active.id) : [];
      if (totalCount >= 2 && pending.length > 0) {
        room.roundStage = 'FINAL_CHECK';
        room.finalCheckPendingIds = pending;
        startTurnOnRoom(room, now, pending[0]);
      } else {
        const alive = getAlivePlayers(room);
        if ((totalCount >= 2 && alive.length <= 1) || alive.length === 0) {
          await finishMatchAsync(room);
        } else if (!advancePromptOnRoom(room)) {
          await finishMatchAsync(room);
        } else {
          startTurnOnRoom(room, now);
        }
      }
    } else {
      // Already in FINAL_CHECK: remove timed-out player from pending queue
      if (active) {
        room.finalCheckPendingIds = room.finalCheckPendingIds.filter((id) => id !== active.id);
      }
      room.finalCheckPendingIds = room.finalCheckPendingIds.filter((id) => {
        const p = room.players[id];
        return Boolean(p) && !p.eliminated;
      });

      if (room.finalCheckPendingIds.length > 0) {
        startTurnOnRoom(room, now, room.finalCheckPendingIds[0]);
      } else {
        const alive = getAlivePlayers(room);
        if ((totalCount >= 2 && alive.length <= 1) || alive.length === 0) {
          await finishMatchAsync(room);
        } else if (!advancePromptOnRoom(room)) {
          await finishMatchAsync(room);
        } else {
          startTurnOnRoom(room, now);
        }
      }
    }
    changed = true;
  }

  return changed;
}

export async function handleStoredRoomAction(params: {
  roomCode: string;
  playerId: string;
  action: Record<string, unknown>;
}): Promise<{
  room?: SerializableRoom;
  wordFeedback?: WordValidationResult;
  error?: string;
  left?: boolean;
}> {
  const code = params.roomCode.trim().toUpperCase();
  const raw = await loadRoomStateJson(code);
  if (!raw) return { error: 'Raum existiert nicht mehr.' };

  const room = JSON.parse(raw) as SerializableRoom;
  await advanceTimersInRoom(room);

  const player = room.players[params.playerId];
  if (!player) return { error: 'Du bist nicht in diesem Raum.' };

  const now = Date.now();
  player.lastSeenAt = now;
  player.connected = true;

  const type = String(params.action.type || '');

  switch (type) {
    case 'leave_room': {
      const wasHost = player.isHost;
      const wasActive = room.activePlayerId === player.id && room.phase === 'PLAYING';
      delete room.players[player.id];
      room.playerOrder = room.playerOrder.filter((id) => id !== player.id);
      room.finalCheckPendingIds = (room.finalCheckPendingIds ?? []).filter((id) => id !== player.id);

      if (room.playerOrder.length === 0) {
        await deleteRoomStateJson(code);
        return { left: true };
      }
      if (wasHost) {
        const nextHost = room.players[room.playerOrder[0]];
        if (nextHost) nextHost.isHost = true;
      }
      if (wasActive) {
        const alive = getAlivePlayers(room);
        if (room.roundStage === 'FINAL_CHECK' && room.finalCheckPendingIds.length > 0) {
          startTurnOnRoom(room, now, room.finalCheckPendingIds[0]);
        } else if (room.playerOrder.length >= 2 && alive.length <= 1) {
          await finishMatchAsync(room);
        } else {
          if (room.roundStage === 'FINAL_CHECK') {
            if (!advancePromptOnRoom(room)) {
              await finishMatchAsync(room);
              await saveRoomStateJson(code, JSON.stringify(room));
              return { left: true };
            }
          }
          startTurnOnRoom(room, now);
        }
      }
      await saveRoomStateJson(code, JSON.stringify(room));
      return { left: true };
    }

    case 'update_name': {
      const clean = sanitizeName(String(params.action.name || ''));
      if (clean) player.name = clean;
      break;
    }

    case 'toggle_ready':
      if (room.phase === 'LOBBY') player.isReady = !player.isReady;
      break;

    case 'update_settings': {
      if (!player.isHost) return { error: 'Nur der Host darf Einstellungen ändern.' };
      if (room.phase !== 'LOBBY') return { error: 'Einstellungen nur in der Lobby änderbar.' };
      room.settings = mergeRoomSettings(
        room.settings,
        (params.action.settings as Partial<RoomSettings>) ?? {}
      );
      break;
    }

    case 'start_game': {
      if (!player.isHost) return { error: 'Nur der Host kann starten.' };
      const prompts = selectPromptsForMatch({
        ...room.settings,
        totalRounds: Math.max(room.settings.totalRounds, 24),
      });
      room.customPromptList = prompts;
      room.currentRound = 1;
      room.turnNumber = 0;
      room.turnsOnCurrentPrompt = 0;
      room.roundStage = 'NORMAL';
      room.finalCheckPendingIds = [];
      room.usedWordsInRound = [];
      room.lastTurnEvent = undefined;
      room.activePlayerId = null;

      for (const p of Object.values(room.players)) {
        p.lives = room.settings.startingLives;
        p.maxLives = room.settings.startingLives;
        p.eliminated = false;
        p.score = 0;
        p.depthMeters = 0;
        p.streak = 0;
        p.roundStatus = 'wartend';
        p.wrongAttemptsThisRound = 0;
        p.correctWordsTotal = 0;
        p.krillionCount = 0;
        p.lastWord = undefined;
        p.bestSingleWord = undefined;
        p.myAcceptedInPrompt = [];
      }

      room.phase = 'COUNTDOWN';
      room.countdownEndsAt = now + 2500;
      room.turnEndsAt = undefined;
      room.pausedRemainingMs = undefined;
      break;
    }

    case 'pause_game':
      if (!player.isHost) return { error: 'Nur Host' };
      if (room.phase === 'PLAYING' && room.turnEndsAt) {
        room.pausedRemainingMs = Math.max(1000, room.turnEndsAt - now);
        room.turnEndsAt = undefined;
        room.phase = 'PAUSED';
      }
      break;

    case 'resume_game':
      if (!player.isHost) return { error: 'Nur Host' };
      if (room.phase === 'PAUSED' && room.pausedRemainingMs) {
        room.turnEndsAt = now + room.pausedRemainingMs;
        room.pausedRemainingMs = undefined;
        room.phase = 'PLAYING';
      }
      break;

    case 'end_round_early':
      if (!player.isHost) return { error: 'Nur Host' };
      if (room.phase === 'PLAYING' || room.phase === 'PAUSED') {
        if (!advancePromptOnRoom(room)) {
          await finishMatchAsync(room);
        } else {
          startTurnOnRoom(room, now);
        }
      }
      break;

    case 'end_game':
      if (!player.isHost) return { error: 'Nur Host' };
      await finishMatchAsync(room);
      break;

    case 'restart_lobby':
      if (!player.isHost) return { error: 'Nur Host' };
      room.phase = 'LOBBY';
      room.roundStage = 'NORMAL';
      room.finalCheckPendingIds = [];
      room.currentRound = 0;
      room.turnNumber = 0;
      room.turnsOnCurrentPrompt = 0;
      room.activePlayerId = null;
      room.usedWordsInRound = [];
      room.lastTurnEvent = undefined;
      room.turnEndsAt = undefined;
      room.countdownEndsAt = undefined;
      room.pausedRemainingMs = undefined;
      for (const p of Object.values(room.players)) {
        p.lives = room.settings.startingLives;
        p.maxLives = room.settings.startingLives;
        p.eliminated = false;
        p.score = 0;
        p.depthMeters = 0;
        p.streak = 0;
        p.roundStatus = 'wartend';
        p.wrongAttemptsThisRound = 0;
        p.lastWord = undefined;
        p.myAcceptedInPrompt = [];
        p.isReady = p.isHost;
      }
      break;

    case 'kick_player': {
      if (!player.isHost) return { error: 'Nur Host' };
      const targetId = String(params.action.targetPlayerId || '');
      if (targetId && targetId !== player.id && room.players[targetId]) {
        delete room.players[targetId];
        room.playerOrder = room.playerOrder.filter((id) => id !== targetId);
      }
      break;
    }

    case 'submit_word': {
      const rawWord = String(params.action.word || '').trim();
      if (room.phase !== 'PLAYING') {
        return { room, error: 'Gerade läuft kein Zug.' };
      }
      if (room.activePlayerId !== player.id) {
        return {
          room,
          wordFeedback: {
            accepted: false,
            word: rawWord,
            normalizedWord: rawWord,
            rarityTier: 'ungueltig',
            points: 0,
            depthMeters: 0,
            reason: 'Du bist gerade nicht am Zug!',
          },
        };
      }
      if (!rawWord) return { room };

      const lower = rawWord.toLowerCase();
      if (room.usedWordsInRound.some((w) => w.word.toLowerCase() === lower)) {
        const fb: WordValidationResult = {
          accepted: false,
          word: rawWord,
          normalizedWord: rawWord,
          rarityTier: 'ungueltig',
          points: 0,
          depthMeters: 0,
          reason: `„${rawWord}“ wurde schon genannt – nimm ein anderes Wort!`,
        };
        return { room, wordFeedback: fb };
      }

      const submittedTurnNumber = room.turnNumber;
      const pool = getPromptPool(room);
      const prompt = pool[(room.currentRound - 1) % pool.length];
      const result = await validateWordForPrompt(rawWord, prompt, room.settings);

      await recordWordAttemptStatAsync(
        player.id,
        player.name,
        result.accepted,
        result.normalizedWord,
        result.points,
        result.rarityTier === 'krillion'
      );

      // Check if turn expired during async validation
      if (await advanceTimersInRoom(room)) {
        await saveRoomStateJson(code, JSON.stringify(room));
        return { room };
      }
      if (
        room.phase !== 'PLAYING' ||
        room.activePlayerId !== player.id ||
        room.turnNumber !== submittedTurnNumber
      ) {
        return { room };
      }

      if (!result.accepted) {
        player.wrongAttemptsThisRound += 1;
        await saveRoomStateJson(code, JSON.stringify(room));
        return { room, wordFeedback: result };
      }

      const normalizedLower = result.normalizedWord.toLowerCase();
      if (room.usedWordsInRound.some((w) => w.word.toLowerCase() === normalizedLower)) {
        player.wrongAttemptsThisRound += 1;
        const dupFb: WordValidationResult = {
          accepted: false,
          word: rawWord,
          normalizedWord: result.normalizedWord,
          rarityTier: 'ungueltig',
          points: 0,
          depthMeters: 0,
          reason: `„${result.normalizedWord}“ wurde schon genannt – nimm ein anderes Wort!`,
        };
        await saveRoomStateJson(code, JSON.stringify(room));
        return { room, wordFeedback: dupFb };
      }

      room.usedWordsInRound.push({
        word: result.normalizedWord,
        playerId: player.id,
        playerName: player.name,
        playerColor: player.color,
        points: result.points,
        tier: result.rarityTier,
      });

      player.score += result.points;
      player.depthMeters = player.score * 10;
      player.streak = (player.streak ?? 0) + 1;
      player.correctWordsTotal += 1;
      if (result.rarityTier === 'krillion') player.krillionCount += 1;
      player.lastWord = {
        word: result.normalizedWord,
        points: result.points,
        tier: result.rarityTier,
      };
      if (!player.bestSingleWord || result.points > player.bestSingleWord.points) {
        player.bestSingleWord = {
          word: result.normalizedWord,
          points: result.points,
          tier: result.rarityTier,
        };
      }
      player.myAcceptedInPrompt.push({
        word: result.normalizedWord,
        points: result.points,
        depthMeters: result.depthMeters,
        tier: result.rarityTier,
        reason: result.reason,
      });

      room.turnsOnCurrentPrompt += 1;
      room.lastTurnEvent = {
        id: room.eventCounter++,
        type: 'accepted',
        playerId: player.id,
        playerName: player.name,
        word: result.normalizedWord,
        points: result.points,
        tier: result.rarityTier,
        autoCorrectedFrom: result.autoCorrectedFrom,
      };

      // Same-question rule: stay on current prompt in NORMAL; in FINAL_CHECK, advance queue then change prompt!
      if (room.roundStage === 'FINAL_CHECK') {
        room.finalCheckPendingIds = (room.finalCheckPendingIds ?? []).filter(
          (id) => id !== player.id
        );
        room.finalCheckPendingIds = room.finalCheckPendingIds.filter((id) => {
          const p = room.players[id];
          return Boolean(p) && !p.eliminated;
        });

        if (room.finalCheckPendingIds.length > 0) {
          startTurnOnRoom(room, Date.now(), room.finalCheckPendingIds[0]);
        } else {
          const alive = getAlivePlayers(room);
          const totalCount = Object.keys(room.players).length;
          if ((totalCount >= 2 && alive.length <= 1) || alive.length === 0) {
            await finishMatchAsync(room);
          } else if (!advancePromptOnRoom(room)) {
            await finishMatchAsync(room);
          } else {
            startTurnOnRoom(room, Date.now());
          }
        }
      } else {
        startTurnOnRoom(room, Date.now());
      }

      await saveRoomStateJson(code, JSON.stringify(room));
      return { room, wordFeedback: result };
    }
  }

  room.updatedAt = now;
  await saveRoomStateJson(code, JSON.stringify(room));
  return { room };
}

export function buildClientRoomState(
  room: SerializableRoom,
  myPlayerId: string
): RoomStatePayload {
  const ordered = room.playerOrder
    .map((id) => room.players[id])
    .filter((p): p is SerializablePlayer => Boolean(p));

  const publicPlayers: PlayerInfo[] = ordered.map((p) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    isHost: p.isHost,
    connected: p.connected,
    isReady: p.isReady,
    lives: p.lives,
    maxLives: p.maxLives,
    eliminated: p.eliminated,
    score: p.score,
    depthMeters: p.depthMeters,
    streak: p.streak ?? 0,
    roundStatus: p.roundStatus,
    acceptedCountThisRound: p.myAcceptedInPrompt.length,
    wrongAttemptsThisRound: p.wrongAttemptsThisRound,
    correctWordsTotal: p.correctWordsTotal,
    krillionCount: p.krillionCount,
    lastWord: p.lastWord,
    bestSingleWord: p.bestSingleWord,
  }));

  const pool = getPromptPool(room);
  const promptDef =
    room.currentRound >= 1 && pool.length > 0
      ? pool[(room.currentRound - 1) % pool.length]
      : undefined;

  const currentPrompt = promptDef
    ? {
        id: promptDef.id,
        roundNumber: room.currentRound,
        totalRounds: room.settings.totalRounds,
        category: promptDef.category,
        categoryLabel: getCategoryLabel(promptDef.category),
        promptText: promptDef.promptText,
        constraintHint: promptDef.constraintHint,
        difficulty: promptDef.difficulty,
      }
    : undefined;

  const sortedWinner = [...publicPlayers].sort((a, b) => {
    if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
    return b.score - a.score;
  });

  const me = room.players[myPlayerId];

  return {
    code: room.code,
    phase: room.phase,
    roundStage: room.roundStage ?? 'NORMAL',
    finalCheckPendingIds: room.finalCheckPendingIds ?? [],
    settings: room.settings,
    players: publicPlayers,
    myPlayerId,
    activePlayerId: room.activePlayerId,
    turnNumber: room.turnNumber,
    turnsOnCurrentPrompt: room.turnsOnCurrentPrompt,
    currentRound: room.currentRound,
    countdownEndsAt: room.countdownEndsAt,
    roundEndsAt: room.turnEndsAt,
    turnEndsAt: room.turnEndsAt,
    pausedRemainingMs: room.pausedRemainingMs,
    currentPrompt,
    usedWordsInRound: room.usedWordsInRound.slice(-14),
    lastTurnEvent: room.lastTurnEvent,
    myAcceptedAnswers: me?.myAcceptedInPrompt ?? [],
    gameWinner: room.phase === 'GAME_OVER' ? sortedWinner[0] : undefined,
    serverTime: Date.now(),
  };
}

export async function listPublicStoredRooms(): Promise<PublicRoomListing[]> {
  const codes = await listStoredRoomCodes();
  const result: PublicRoomListing[] = [];
  const cutoff = Date.now() - 1000 * 60 * 60 * 2;
  for (const code of codes) {
    const raw = await loadRoomStateJson(code);
    if (!raw) continue;
    try {
      const room = JSON.parse(raw) as SerializableRoom;
      if (room.updatedAt < cutoff) continue;
      if (!room.settings.isPublic) continue;
      const count = Object.keys(room.players).length;
      if (count === 0) continue;
      const host = Object.values(room.players).find((p) => p.isHost);
      result.push({
        code: room.code,
        hostName: host?.name ?? 'Host',
        playerCount: count,
        maxPlayers: room.settings.maxPlayers,
        phase: room.phase,
        difficulty: room.settings.difficulty,
        roundDurationSec: room.settings.turnDurationSec,
        totalRounds: room.settings.totalRounds,
      });
    } catch {}
  }
  return result;
}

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
  getPromptById,
  selectPromptsForMatch,
  validateWordForPrompt,
  type PromptDefinition,
} from './promptBank.ts';
import {
  compareAndSwapRoomStateJson,
  deleteRoomStateJson,
  listStoredRoomCodes,
  loadRoomStateJson,
  loadRoomStateWithVersion,
  recordMatchCompletionAsync,
  recordWordAttemptStatAsync,
  saveRoomStateJson,
} from './storage.ts';

const MAX_CAS_RETRIES = 4;

function sleepJitter(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 15 + Math.floor(Math.random() * 25)));
}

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
  isSpectator?: boolean;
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
  version?: number;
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
  const maxLen = Math.max(minLen + 2, Math.min(60, Number(patch.maxWordLength ?? base.maxWordLength)));
  const turnSec = Math.max(4, Math.min(30, Number(patch.turnDurationSec ?? base.turnDurationSec)));
  const lives = Math.max(1, Math.min(5, Number(patch.startingLives ?? base.startingLives)));

  return {
    isPublic: patch.isPublic ?? base.isPublic,
    maxPlayers: Math.max(2, Math.min(12, Number(patch.maxPlayers ?? base.maxPlayers))),
    turnDurationSec: turnSec,
    startingLives: lives,
    turnsPerPrompt: Math.max(2, Math.min(20, Number(patch.turnsPerPrompt ?? base.turnsPerPrompt))),
    roundDurationSec: turnSec,
    totalRounds: Math.max(1, Math.min(50, Number(patch.totalRounds ?? base.totalRounds))),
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
    isSpectator: false,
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

  for (let attempt = 0; attempt < 10; attempt++) {
    const code = generateRoomCode();
    const room: SerializableRoom = {
      code,
      version: 1,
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
    const created = await compareAndSwapRoomStateJson(code, -1, 1, JSON.stringify(room));
    if (created) {
      return { room, playerId };
    }
  }

  const fallbackCode = generateRoomCode();
  const fallbackRoom: SerializableRoom = {
    code: fallbackCode,
    version: 1,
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
  await saveRoomStateJson(fallbackCode, JSON.stringify(fallbackRoom), 1);
  return { room: fallbackRoom, playerId };
}

export async function getAndAdvanceStoredRoom(
  roomCode: string,
  playerId: string
): Promise<{ room?: SerializableRoom; expired?: boolean; kicked?: boolean }> {
  const code = roomCode.trim().toUpperCase();
  for (let attempt = 0; attempt <= MAX_CAS_RETRIES; attempt++) {
    const loaded = await loadRoomStateWithVersion(code);
    if (!loaded) {
      return { expired: true };
    }
    const room = JSON.parse(loaded.json) as SerializableRoom;
    room.version = loaded.version;
    const prevPhase = room.phase;
    const changed = advanceTimersSync(room);

    if (!room.players[playerId]) {
      if (changed) {
        const nextVer = loaded.version + 1;
        room.version = nextVer;
        room.updatedAt = Date.now();
        await compareAndSwapRoomStateJson(code, loaded.version, nextVer, JSON.stringify(room));
      }
      return { room, kicked: true };
    }

    if (!changed) {
      return { room };
    }

    const nextVersion = loaded.version + 1;
    room.version = nextVersion;
    room.updatedAt = Date.now();
    const ok = await compareAndSwapRoomStateJson(
      code,
      loaded.version,
      nextVersion,
      JSON.stringify(room)
    );
    if (ok) {
      if (prevPhase !== 'GAME_OVER' && room.phase === 'GAME_OVER' && room.turnNumber > 0) {
        await recordMatchIfFinished(room);
      }
      return { room };
    }
    await sleepJitter();
  }

  const latest = await loadRoomStateWithVersion(code);
  if (!latest) return { expired: true };
  const room = JSON.parse(latest.json) as SerializableRoom;
  room.version = latest.version;
  if (!room.players[playerId]) return { room, kicked: true };
  return { room };
}

export async function joinStoredRoom(
  roomCode: string,
  playerName: string,
  playerToken: string
): Promise<{ room?: SerializableRoom; error?: string; notFound?: boolean }> {
  const code = roomCode.trim().toUpperCase();

  for (let attempt = 0; attempt <= MAX_CAS_RETRIES; attempt++) {
    const loaded = await loadRoomStateWithVersion(code);
    if (!loaded) {
      return { error: `Raum „${code}“ nicht gefunden.`, notFound: true };
    }
    const room = JSON.parse(loaded.json) as SerializableRoom;
    room.version = loaded.version;
    const prevPhase = room.phase;
    const timerChanged = advanceTimersSync(room);

    const now = Date.now();
    const existing = room.players[playerToken];
    if (existing) {
      const cleanName = sanitizeName(playerName);
      const nameChanged = Boolean(cleanName && cleanName !== existing.name);
      const needsSave = timerChanged || !existing.connected || nameChanged;
      existing.connected = true;
      existing.lastSeenAt = now;
      if (cleanName) existing.name = cleanName;
      if (!needsSave) {
        return { room };
      }
      const nextVersion = loaded.version + 1;
      room.version = nextVersion;
      room.updatedAt = now;
      const ok = await compareAndSwapRoomStateJson(
        code,
        loaded.version,
        nextVersion,
        JSON.stringify(room)
      );
      if (ok) {
        if (prevPhase !== 'GAME_OVER' && room.phase === 'GAME_OVER' && room.turnNumber > 0) {
          await recordMatchIfFinished(room);
        }
        return { room };
      }
      await sleepJitter();
      continue;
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
      isSpectator: isMidGame,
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

    const nextVersion = loaded.version + 1;
    room.version = nextVersion;
    room.updatedAt = now;
    const ok = await compareAndSwapRoomStateJson(
      code,
      loaded.version,
      nextVersion,
      JSON.stringify(room)
    );
    if (ok) {
      if (prevPhase !== 'GAME_OVER' && room.phase === 'GAME_OVER' && room.turnNumber > 0) {
        await recordMatchIfFinished(room);
      }
      return { room };
    }
    await sleepJitter();
  }

  return { error: 'Raum ist gerade beschäftigt – bitte nochmal versuchen.' };
}

function getPromptPool(room: SerializableRoom): PromptDefinition[] {
  const customMap = new Map<string, PromptDefinition>(
    (room.customPromptList ?? []).map((p) => [p.id, p])
  );
  if (Array.isArray(room.promptIds) && room.promptIds.length > 0) {
    const hydrated: PromptDefinition[] = [];
    for (const pid of room.promptIds) {
      const def = getPromptById(pid) ?? customMap.get(pid);
      if (def) hydrated.push(def);
    }
    if (hydrated.length > 0) return hydrated;
  }
  // Backwards compatibility for legacy snapshots that stored full prompts in customPromptList
  if (Array.isArray(room.customPromptList) && room.customPromptList.length > 0) {
    return room.customPromptList.map((p) => getPromptById(p.id) ?? p);
  }
  return selectPromptsForMatch({
    ...room.settings,
    totalRounds: Math.max(room.settings.totalRounds, 30),
  });
}

function getParticipantCount(room: SerializableRoom): number {
  return Object.values(room.players).filter((p) => !p.isSpectator).length;
}

function getAlivePlayers(room: SerializableRoom): SerializablePlayer[] {
  return room.playerOrder
    .map((id) => room.players[id])
    .filter((p): p is SerializablePlayer => Boolean(p) && !p.eliminated && !p.isSpectator);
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
  const participants = getParticipantCount(room);
  if (
    room.roundStage !== 'FINAL_CHECK' &&
    (alive.length === 0 || (participants >= 2 && alive.length <= 1))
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

async function recordMatchIfFinished(room: SerializableRoom): Promise<void> {
  const participants = Object.values(room.players).filter((p) => !p.isSpectator);
  const sorted = (participants.length > 0 ? participants : Object.values(room.players)).sort(
    (a, b) => {
      if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
      return b.score - a.score;
    }
  );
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

function advanceTimersSync(room: SerializableRoom): boolean {
  const now = Date.now();
  let changed = false;

  if (room.phase === 'COUNTDOWN' && room.countdownEndsAt && now >= room.countdownEndsAt) {
    room.phase = 'PLAYING';
    room.countdownEndsAt = undefined;
    startTurnOnRoom(room, now);
    changed = true;
  }

  if (room.phase === 'PLAYING' && room.turnEndsAt && now >= room.turnEndsAt) {
    room.roundStage = room.roundStage ?? 'NORMAL';
    room.finalCheckPendingIds = room.finalCheckPendingIds ?? [];

    const active = room.activePlayerId ? room.players[room.activePlayerId] : undefined;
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

    const participants = getParticipantCount(room);

    if (room.roundStage === 'NORMAL') {
      const pending = active ? getAliveOrderedIdsAfter(room, active.id) : [];
      if (participants >= 2 && pending.length > 0) {
        room.roundStage = 'FINAL_CHECK';
        room.finalCheckPendingIds = pending;
        startTurnOnRoom(room, now, pending[0]);
      } else {
        const alive = getAlivePlayers(room);
        if ((participants >= 2 && alive.length <= 1) || alive.length === 0) {
          finishMatchSync(room);
        } else if (!advancePromptOnRoom(room)) {
          finishMatchSync(room);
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
        return Boolean(p) && !p.eliminated && !p.isSpectator;
      });

      if (room.finalCheckPendingIds.length > 0) {
        startTurnOnRoom(room, now, room.finalCheckPendingIds[0]);
      } else {
        const alive = getAlivePlayers(room);
        if ((participants >= 2 && alive.length <= 1) || alive.length === 0) {
          finishMatchSync(room);
        } else if (!advancePromptOnRoom(room)) {
          finishMatchSync(room);
        } else {
          startTurnOnRoom(room, now);
        }
      }
    }
    changed = true;
  }

  return changed;
}

export async function advanceTimersInRoom(room: SerializableRoom): Promise<boolean> {
  return advanceTimersSync(room);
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
  expired?: boolean;
  kicked?: boolean;
  transient?: boolean;
}> {
  const code = params.roomCode.trim().toUpperCase();
  const type = String(params.action.type || '');
  let cachedValidation: { key: string; result: WordValidationResult } | null = null;

  for (let attempt = 0; attempt <= MAX_CAS_RETRIES; attempt++) {
    const loaded = await loadRoomStateWithVersion(code);
    if (!loaded) {
      return { expired: true, error: 'Raum existiert nicht mehr.' };
    }

    const room = JSON.parse(loaded.json) as SerializableRoom;
    room.version = loaded.version;
    const prevPhase = room.phase;
    let timerChanged = advanceTimersSync(room);

    const player = room.players[params.playerId];
    if (!player) {
      if (timerChanged) {
        const nextVer = loaded.version + 1;
        room.version = nextVer;
        room.updatedAt = Date.now();
        await compareAndSwapRoomStateJson(code, loaded.version, nextVer, JSON.stringify(room));
      }
      return { kicked: true, error: 'Du bist nicht mehr in diesem Raum.' };
    }

    const now = Date.now();
    player.lastSeenAt = now;
    player.connected = true;

    let mutated = false;
    let shouldDelete = false;
    let left = false;
    let wordFeedback: WordValidationResult | undefined;
    let error: string | undefined;
    let pendingWordStat: {
      playerId: string;
      playerName: string;
      result: WordValidationResult;
    } | null = null;

    switch (type) {
      case 'sync_state':
        // Avoid needless writes unless timers actually advanced
        break;

      case 'leave_room': {
        const wasHost = player.isHost;
        const wasActive = room.activePlayerId === player.id && room.phase === 'PLAYING';
        delete room.players[player.id];
        room.playerOrder = room.playerOrder.filter((id) => id !== player.id);
        room.finalCheckPendingIds = (room.finalCheckPendingIds ?? []).filter(
          (id) => id !== player.id
        );
        left = true;
        mutated = true;

        if (room.playerOrder.length === 0) {
          shouldDelete = true;
          break;
        }
        if (wasHost) {
          const nextHost = room.players[room.playerOrder[0]];
          if (nextHost) nextHost.isHost = true;
        }
        if (wasActive) {
          const alive = getAlivePlayers(room);
          const participants = getParticipantCount(room);
          if (room.roundStage === 'FINAL_CHECK' && room.finalCheckPendingIds.length > 0) {
            startTurnOnRoom(room, now, room.finalCheckPendingIds[0]);
          } else if (participants >= 2 && alive.length <= 1) {
            finishMatchSync(room);
          } else {
            if (room.roundStage === 'FINAL_CHECK') {
              if (!advancePromptOnRoom(room)) {
                finishMatchSync(room);
                break;
              }
            }
            startTurnOnRoom(room, now);
          }
        } else if (room.phase === 'PLAYING' && room.roundStage !== 'FINAL_CHECK') {
          const alive = getAlivePlayers(room);
          const participants = getParticipantCount(room);
          if (participants >= 2 && alive.length <= 1) {
            finishMatchSync(room);
          }
        }
        break;
      }

      case 'update_name': {
        const clean = sanitizeName(String(params.action.name || ''));
        if (clean && clean !== player.name) {
          player.name = clean;
          mutated = true;
        }
        break;
      }

      case 'toggle_ready':
        if (room.phase === 'LOBBY') {
          player.isReady = !player.isReady;
          mutated = true;
        }
        break;

      case 'update_settings': {
        if (!player.isHost) {
          error = 'Nur der Host darf Einstellungen ändern.';
          break;
        }
        if (room.phase !== 'LOBBY') {
          error = 'Einstellungen nur in der Lobby änderbar.';
          break;
        }
        room.settings = mergeRoomSettings(
          room.settings,
          (params.action.settings as Partial<RoomSettings>) ?? {}
        );
        mutated = true;
        break;
      }

      case 'start_game': {
        if (!player.isHost) {
          error = 'Nur der Host kann starten.';
          break;
        }
        const prompts = selectPromptsForMatch({
          ...room.settings,
          totalRounds: Math.max(room.settings.totalRounds, 30),
        });
        // Persist IDs + custom prompts only so built-in structuralCheck functions are re-hydrated cleanly
        room.promptIds = prompts.map((p) => p.id);
        room.customPromptList = prompts.filter((p) => p.category === 'eigene');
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
          p.isSpectator = false;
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
        mutated = true;
        break;
      }

      case 'pause_game':
        if (!player.isHost) {
          error = 'Nur Host';
          break;
        }
        if (room.phase === 'PLAYING' && room.turnEndsAt) {
          room.pausedRemainingMs = Math.max(1000, room.turnEndsAt - now);
          room.turnEndsAt = undefined;
          room.phase = 'PAUSED';
          mutated = true;
        }
        break;

      case 'resume_game':
        if (!player.isHost) {
          error = 'Nur Host';
          break;
        }
        if (room.phase === 'PAUSED' && room.pausedRemainingMs) {
          room.turnEndsAt = now + room.pausedRemainingMs;
          room.pausedRemainingMs = undefined;
          room.phase = 'PLAYING';
          mutated = true;
        }
        break;

      case 'end_round_early':
        if (!player.isHost) {
          error = 'Nur Host';
          break;
        }
        if (room.phase === 'PLAYING' || room.phase === 'PAUSED') {
          if (!advancePromptOnRoom(room)) {
            finishMatchSync(room);
          } else {
            startTurnOnRoom(room, now);
          }
          mutated = true;
        }
        break;

      case 'end_game':
        if (!player.isHost) {
          error = 'Nur Host';
          break;
        }
        finishMatchSync(room);
        mutated = true;
        break;

      case 'restart_lobby':
        if (!player.isHost) {
          error = 'Nur Host';
          break;
        }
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
          p.isSpectator = false;
          p.score = 0;
          p.depthMeters = 0;
          p.streak = 0;
          p.roundStatus = 'wartend';
          p.wrongAttemptsThisRound = 0;
          p.lastWord = undefined;
          p.myAcceptedInPrompt = [];
          p.isReady = p.isHost;
        }
        mutated = true;
        break;

      case 'kick_player': {
        if (!player.isHost) {
          error = 'Nur Host';
          break;
        }
        const targetId = String(params.action.targetPlayerId || '');
        if (targetId && targetId !== player.id && room.players[targetId]) {
          const wasActive = room.activePlayerId === targetId && room.phase === 'PLAYING';
          delete room.players[targetId];
          room.playerOrder = room.playerOrder.filter((id) => id !== targetId);
          room.finalCheckPendingIds = (room.finalCheckPendingIds ?? []).filter(
            (id) => id !== targetId
          );
          if (wasActive) {
            const alive = getAlivePlayers(room);
            const participants = getParticipantCount(room);
            if (room.roundStage === 'FINAL_CHECK' && room.finalCheckPendingIds.length > 0) {
              startTurnOnRoom(room, now, room.finalCheckPendingIds[0]);
            } else if (participants >= 2 && alive.length <= 1) {
              finishMatchSync(room);
            } else if (room.roundStage === 'FINAL_CHECK') {
              if (!advancePromptOnRoom(room)) {
                finishMatchSync(room);
              } else {
                startTurnOnRoom(room, now);
              }
            } else {
              startTurnOnRoom(room, now);
            }
          } else if (room.phase === 'PLAYING' && room.roundStage !== 'FINAL_CHECK') {
            const alive = getAlivePlayers(room);
            const participants = getParticipantCount(room);
            if (participants >= 2 && alive.length <= 1) {
              finishMatchSync(room);
            }
          }
          mutated = true;
        }
        break;
      }

      case 'submit_word': {
        const rawWord = String(params.action.word || '').replace(/\s+/g, ' ').trim();
        if (room.phase !== 'PLAYING') {
          error = 'Gerade läuft kein Zug.';
          break;
        }
        if (room.activePlayerId !== player.id) {
          wordFeedback = {
            accepted: false,
            word: rawWord,
            normalizedWord: rawWord,
            rarityTier: 'ungueltig',
            points: 0,
            depthMeters: 0,
            reason: 'Du bist gerade nicht am Zug!',
          };
          break;
        }
        if (!rawWord) break;

        const lower = rawWord.toLowerCase();
        if (
          room.usedWordsInRound.some(
            (w) => w.word.replace(/\s+/g, ' ').trim().toLowerCase() === lower
          )
        ) {
          wordFeedback = {
            accepted: false,
            word: rawWord,
            normalizedWord: rawWord,
            rarityTier: 'ungueltig',
            points: 0,
            depthMeters: 0,
            reason: `„${rawWord}“ wurde schon genannt – nimm ein anderes Wort!`,
          };
          break;
        }

        const submittedTurnNumber = room.turnNumber;
        const submittedAt = Date.now();
        const submittedTurnEndsAt = room.turnEndsAt;
        const pool = getPromptPool(room);
        const prompt = pool[(room.currentRound - 1) % pool.length];
        if (!prompt) break;

        const cacheKey = `${prompt.id}|${rawWord}`;
        let result: WordValidationResult;
        if (cachedValidation && cachedValidation.key === cacheKey) {
          result = cachedValidation.result;
        } else {
          result = await validateWordForPrompt(rawWord, prompt, room.settings);
          cachedValidation = { key: cacheKey, result };
        }

        // Only reject for timeout if the submission itself arrived after the turn expired
        if (submittedTurnEndsAt !== undefined && submittedAt > submittedTurnEndsAt + 300) {
          if (advanceTimersSync(room)) {
            timerChanged = true;
          }
          break;
        }
        if (
          room.phase !== 'PLAYING' ||
          room.activePlayerId !== player.id ||
          room.turnNumber !== submittedTurnNumber
        ) {
          break;
        }

        pendingWordStat = {
          playerId: player.id,
          playerName: player.name,
          result,
        };

        if (!result.accepted) {
          player.wrongAttemptsThisRound += 1;
          wordFeedback = result;
          mutated = true;
          if (advanceTimersSync(room)) {
            timerChanged = true;
          }
          break;
        }

        const normalizedLower = result.normalizedWord.replace(/\s+/g, ' ').trim().toLowerCase();
        if (
          room.usedWordsInRound.some(
            (w) => w.word.replace(/\s+/g, ' ').trim().toLowerCase() === normalizedLower
          )
        ) {
          player.wrongAttemptsThisRound += 1;
          wordFeedback = {
            accepted: false,
            word: rawWord,
            normalizedWord: result.normalizedWord,
            rarityTier: 'ungueltig',
            points: 0,
            depthMeters: 0,
            reason: `„${result.normalizedWord}“ wurde schon genannt – nimm ein anderes Wort!`,
          };
          pendingWordStat = null;
          mutated = true;
          if (advanceTimersSync(room)) {
            timerChanged = true;
          }
          break;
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
            return Boolean(p) && !p.eliminated && !p.isSpectator;
          });

          if (room.finalCheckPendingIds.length > 0) {
            startTurnOnRoom(room, Date.now(), room.finalCheckPendingIds[0]);
          } else {
            const alive = getAlivePlayers(room);
            const participants = getParticipantCount(room);
            if ((participants >= 2 && alive.length <= 1) || alive.length === 0) {
              finishMatchSync(room);
            } else if (!advancePromptOnRoom(room)) {
              finishMatchSync(room);
            } else {
              startTurnOnRoom(room, Date.now());
            }
          }
        } else {
          startTurnOnRoom(room, Date.now());
        }

        wordFeedback = result;
        mutated = true;
        break;
      }
    }

    if (shouldDelete) {
      await deleteRoomStateJson(code);
      return { left: true };
    }

    if (!mutated && !timerChanged) {
      return { room, wordFeedback, error };
    }

    const nextVersion = loaded.version + 1;
    room.version = nextVersion;
    room.updatedAt = Date.now();
    const ok = await compareAndSwapRoomStateJson(
      code,
      loaded.version,
      nextVersion,
      JSON.stringify(room)
    );
    if (ok) {
      if (pendingWordStat) {
        await recordWordAttemptStatAsync(
          pendingWordStat.playerId,
          pendingWordStat.playerName,
          pendingWordStat.result.accepted,
          pendingWordStat.result.normalizedWord,
          pendingWordStat.result.points,
          pendingWordStat.result.rarityTier === 'krillion'
        );
      }
      if (prevPhase !== 'GAME_OVER' && room.phase === 'GAME_OVER' && room.turnNumber > 0) {
        await recordMatchIfFinished(room);
      }
      if (left) {
        return { left: true };
      }
      return { room, wordFeedback, error };
    }
    await sleepJitter();
  }

  if (type === 'sync_state') {
    const latest = await loadRoomStateWithVersion(code);
    if (!latest) return { expired: true, error: 'Raum existiert nicht mehr.' };
    const room = JSON.parse(latest.json) as SerializableRoom;
    room.version = latest.version;
    return { room };
  }

  return { transient: true, error: 'Gerade viel los im Raum – bitte nochmal absenden.' };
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

  const promptDef =
    room.currentRound >= 1
      ? (() => {
          const pool = getPromptPool(room);
          return pool.length > 0 ? pool[(room.currentRound - 1) % pool.length] : undefined;
        })()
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
    const aSpec = Boolean(room.players[a.id]?.isSpectator);
    const bSpec = Boolean(room.players[b.id]?.isSpectator);
    if (aSpec !== bSpec) return aSpec ? 1 : -1;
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
    usedWordsInRound: room.usedWordsInRound.slice(-40),
    lastTurnEvent: room.lastTurnEvent,
    myAcceptedAnswers: me?.myAcceptedInPrompt ?? [],
    gameWinner: room.phase === 'GAME_OVER' ? sortedWinner[0] : undefined,
    serverTime: Date.now(),
    stateVersion: room.version ?? 1,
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

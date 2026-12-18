import { customAlphabet } from 'nanoid';
import type {
  AvatarAnimationId,
  AvatarFrameId,
  AvatarId,
  JokerType,
  MatchWinReason,
  MyRoundSubmission,
  PetId,
  PlayerInfo,
  PlayerJoker,
  PlayerTitleId,
  PublicRoomListing,
  RarityTier,
  RoomPhase,
  RoomSettings,
  RoomStatePayload,
  RoundStage,
  TeamId,
  TeamState,
  TurnEventNotice,
  TurnWordEntry,
  TypingPreviewState,
  WordValidationResult,
} from '../src/shared/types.ts';
import {
  DEFAULT_ROOM_SETTINGS,
  MIN_TEAM_PLAYERS,
  PLAYER_COLORS,
  TEAM_TIMEOUT_MS,
} from '../src/shared/types.ts';
import {
  DEFAULT_LOBBY_AVATAR,
  LOBBY_BASE_AVATAR_IDS,
  isValidTeamId,
  otherTeamId,
  safeCustomAvatarUrl,
} from '../src/shared/progression.ts';
import {
  isAvatarAllowedForProfile,
  recordAccountMatchOutcome,
  resolveVerifiedAccountProfile,
  type VerifiedAccountProfile,
} from './accountService.ts';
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
import {
  EARTHQUAKE_POINTS,
  EXTRA_TIME_JOKER_MS,
  LUCKY_DIP_BOOT_PENALTY_POINTS,
  LUCKY_DIP_EXTRA_TIME_MS,
  LUCKY_DIP_TREASURE_POINTS,
  MAX_PLAYER_LIVES,
  MAX_TURN_REMAINING_MS,
  MIN_PLAYER_LIVES,
  MIN_TURN_AFTER_PENALTY_MS,
  POINT_STEAL_POINTS,
  ROBIN_HOOD_POINTS,
  TIME_FREEZE_BONUS_MS,
  TIME_PRESSURE_PENALTY_MS,
  autoBalanceUnassignedTeams,
  createInitialTeams,
  describeJokerUsage,
  formatNotReadyError,
  getUnreadyLobbyPlayers,
  maybeAwardJokerOnAcceptedWord,
  maybeAwardJokerOnLifeLost,
  normalizeTargetDepthMeters,
  pickBalancedTeam,
  sanitizeTypingText,
  shuffleArrayInPlace,
  sortPlayersForRanking,
} from './gameRules.ts';

const MAX_CAS_RETRIES = 4;

function sleepJitter(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 15 + Math.floor(Math.random() * 25)));
}

const generateRoomCode = customAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 6);

export { PLAYER_COLORS };

const VALID_COLORS = new Set<string>(PLAYER_COLORS);

function pickValidColor(raw: unknown): string | undefined {
  return typeof raw === 'string' && VALID_COLORS.has(raw) ? raw : undefined;
}

function pickValidAvatar(raw: unknown, verified?: VerifiedAccountProfile | null): AvatarId | undefined {
  return isAvatarAllowedForProfile(raw, verified);
}

function applyVerifiedCosmetics(
  player: {
    accountId?: string;
    customAvatarUrl?: string;
    equippedPet?: PetId;
    avatarAnimation?: AvatarAnimationId;
    avatarFrame?: AvatarFrameId;
    equippedTitle?: PlayerTitleId;
    level?: number;
  },
  verified: VerifiedAccountProfile
): boolean {
  let changed = false;
  if (player.accountId !== verified.accountId) {
    player.accountId = verified.accountId;
    changed = true;
  }
  const safeUrl = safeCustomAvatarUrl(verified.customAvatarUrl);
  if (player.customAvatarUrl !== safeUrl) {
    player.customAvatarUrl = safeUrl;
    changed = true;
  }
  if (player.equippedPet !== verified.equippedPet) {
    player.equippedPet = verified.equippedPet;
    changed = true;
  }
  if (player.avatarAnimation !== verified.avatarAnimation) {
    player.avatarAnimation = verified.avatarAnimation;
    changed = true;
  }
  if (player.avatarFrame !== verified.avatarFrame) {
    player.avatarFrame = verified.avatarFrame;
    changed = true;
  }
  if (player.equippedTitle !== verified.equippedTitle) {
    player.equippedTitle = verified.equippedTitle;
    changed = true;
  }
  const nextLevel =
    typeof verified.level === 'number' && Number.isFinite(verified.level) && verified.level >= 1
      ? Math.floor(verified.level)
      : undefined;
  if (player.level !== nextLevel) {
    player.level = nextLevel;
    changed = true;
  }
  return changed;
}

export interface SerializablePlayer {
  id: string;
  name: string;
  color: string;
  avatar?: AvatarId;
  accountId?: string;
  customAvatarUrl?: string;
  equippedPet?: PetId;
  avatarAnimation?: AvatarAnimationId;
  avatarFrame?: AvatarFrameId;
  equippedTitle?: PlayerTitleId;
  level?: number;
  team?: TeamId;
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
  bestStreak?: number;
  jokersUsedCount?: number;
  closestSaveMs?: number;
  roundStatus: 'wartend' | 'aktiv' | 'fertig' | 'ausgeschieden';
  wrongAttemptsThisRound: number;
  correctWordsTotal: number;
  krillionCount: number;
  lastWord?: { word: string; points: number; tier: RarityTier };
  bestSingleWord?: { word: string; points: number; tier: RarityTier };
  myAcceptedInPrompt: MyRoundSubmission[];
  jokers?: PlayerJoker[];
  safeForPromptRound?: number;
  extraTurnsOwed?: number;
  doublePointsActive?: boolean;
  timePenaltyMs?: number;
  inkedTurn?: number;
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
  previousActivePlayerId?: string | null;
  teams?: Record<TeamId, TeamState>;
  activeTeam?: TeamId | null;
  teamTimeoutEndsAt?: number;
  teamTimeoutByTeam?: TeamId;
  winningTeam?: TeamId;
  turnNumber: number;
  turnsOnCurrentPrompt: number;
  usedWordsInRound: TurnWordEntry[];
  lastTurnEvent?: TurnEventNotice;
  typingPreview?: TypingPreviewState;
  winnerId?: string;
  winReason?: MatchWinReason;
  eventCounter: number;
  countdownEndsAt?: number;
  turnEndsAt?: number;
  turnDurationMs?: number;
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
  const lives = Math.max(
    MIN_PLAYER_LIVES,
    Math.min(MAX_PLAYER_LIVES, Math.round(Number(patch.startingLives ?? base.startingLives)))
  );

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
    enableJokers:
      typeof patch.enableJokers === 'boolean'
        ? patch.enableJokers
        : typeof base.enableJokers === 'boolean'
          ? base.enableJokers
          : DEFAULT_ROOM_SETTINGS.enableJokers,
    teamMode:
      typeof patch.teamMode === 'boolean'
        ? patch.teamMode
        : typeof base.teamMode === 'boolean'
          ? base.teamMode
          : DEFAULT_ROOM_SETTINGS.teamMode,
    targetDepthMeters: normalizeTargetDepthMeters(
      patch.targetDepthMeters,
      base.targetDepthMeters ?? DEFAULT_ROOM_SETTINGS.targetDepthMeters
    ),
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
  partialSettings?: Partial<RoomSettings>,
  profile?: { color?: unknown; avatar?: unknown; authToken?: unknown }
): Promise<{ room: SerializableRoom; playerId: string }> {
  const settings = mergeRoomSettings(DEFAULT_ROOM_SETTINGS, partialSettings ?? {});
  const playerId = playerToken || generateRoomCode();
  const now = Date.now();
  const verified = profile?.authToken
    ? await resolveVerifiedAccountProfile(profile.authToken)
    : null;

  const player: SerializablePlayer = {
    id: playerId,
    name: sanitizeName(playerName) || verified?.displayName || 'Spieler 1',
    color: pickValidColor(profile?.color) ?? verified?.color ?? PLAYER_COLORS[0],
    avatar: pickValidAvatar(profile?.avatar, verified) ?? verified?.avatar ?? DEFAULT_LOBBY_AVATAR,
    team: settings.teamMode ? 'A' : undefined,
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
    bestStreak: 0,
    jokersUsedCount: 0,
    roundStatus: 'wartend',
    wrongAttemptsThisRound: 0,
    correctWordsTotal: 0,
    krillionCount: 0,
    myAcceptedInPrompt: [],
    jokers: [],
    extraTurnsOwed: 0,
    doublePointsActive: false,
    lastSubmitAt: 0,
    lastSeenAt: now,
  };
  if (verified) {
    applyVerifiedCosmetics(player, verified);
  }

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
    const room = normalizeLoadedRoom(JSON.parse(loaded.json) as SerializableRoom, loaded.version);
    const prevPhase = room.phase;
    const changed = advanceTimersSync(room);

    if (!room.players[playerId]) {
      if (changed) {
        const nextVer = loaded.version + 1;
        room.version = nextVer;
        room.updatedAt = Date.now();
        const ok = await compareAndSwapRoomStateJson(
          code,
          loaded.version,
          nextVer,
          JSON.stringify(room)
        );
        if (ok && prevPhase !== 'GAME_OVER' && room.phase === 'GAME_OVER' && room.turnNumber > 0) {
          await recordMatchIfFinished(room);
        }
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
  const room = normalizeLoadedRoom(JSON.parse(latest.json) as SerializableRoom, latest.version);
  if (!room.players[playerId]) return { room, kicked: true };
  return { room };
}

export async function joinStoredRoom(
  roomCode: string,
  playerName: string,
  playerToken: string,
  profile?: { color?: unknown; avatar?: unknown; authToken?: unknown }
): Promise<{ room?: SerializableRoom; error?: string; notFound?: boolean }> {
  const code = roomCode.trim().toUpperCase();
  const verified = profile?.authToken
    ? await resolveVerifiedAccountProfile(profile.authToken)
    : null;

  for (let attempt = 0; attempt <= MAX_CAS_RETRIES; attempt++) {
    const loaded = await loadRoomStateWithVersion(code);
    if (!loaded) {
      return { error: `Raum „${code}“ nicht gefunden.`, notFound: true };
    }
    const room = normalizeLoadedRoom(JSON.parse(loaded.json) as SerializableRoom, loaded.version);
    const prevPhase = room.phase;
    const timerChanged = advanceTimersSync(room);

    const now = Date.now();
    const existing = room.players[playerToken];
    if (existing) {
      const cleanName = sanitizeName(playerName);
      const validColor = pickValidColor(profile?.color) ?? verified?.color;
      const validAvatar = pickValidAvatar(profile?.avatar, verified) ?? verified?.avatar;
      const nameChanged = Boolean(cleanName && cleanName !== existing.name);
      const colorChanged = Boolean(validColor && validColor !== existing.color);
      const avatarChanged = Boolean(validAvatar && validAvatar !== existing.avatar);
      const cosmeticsChanged = verified ? applyVerifiedCosmetics(existing, verified) : false;
      const needsSave =
        timerChanged ||
        !existing.connected ||
        nameChanged ||
        colorChanged ||
        avatarChanged ||
        cosmeticsChanged;
      existing.connected = true;
      existing.lastSeenAt = now;
      if (cleanName) existing.name = cleanName;
      if (validColor) existing.color = validColor;
      if (validAvatar) existing.avatar = validAvatar;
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
      pickValidColor(profile?.color) ??
      verified?.color ??
      PLAYER_COLORS.find((c) => !usedColors.has(c)) ??
      PLAYER_COLORS[room.playerOrder.length % PLAYER_COLORS.length];
    const usedAvatars = new Set(
      Object.values(room.players)
        .map((p) => p.avatar)
        .filter((a): a is AvatarId => Boolean(a))
    );
    const avatar =
      pickValidAvatar(profile?.avatar, verified) ??
      verified?.avatar ??
      LOBBY_BASE_AVATAR_IDS.find((a) => !usedAvatars.has(a)) ??
      LOBBY_BASE_AVATAR_IDS[room.playerOrder.length % LOBBY_BASE_AVATAR_IDS.length];

    const isMidGame = room.phase !== 'LOBBY';
    const cleanName =
      sanitizeName(playerName) ||
      verified?.displayName ||
      `Spieler ${Object.keys(room.players).length + 1}`;
    const assignedTeam =
      room.settings.teamMode && !isMidGame ? pickBalancedTeam(Object.values(room.players)) : undefined;

    const newPlayer: SerializablePlayer = {
      id: playerToken,
      name: cleanName,
      color,
      avatar,
      team: assignedTeam,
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
      bestStreak: 0,
      jokersUsedCount: 0,
      roundStatus: isMidGame ? 'ausgeschieden' : 'wartend',
      wrongAttemptsThisRound: 0,
      correctWordsTotal: 0,
      krillionCount: 0,
      myAcceptedInPrompt: [],
      jokers: [],
      extraTurnsOwed: 0,
      doublePointsActive: false,
      lastSubmitAt: 0,
      lastSeenAt: now,
    };
    if (verified) {
      applyVerifiedCosmetics(newPlayer, verified);
    }
    room.players[playerToken] = newPlayer;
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

function normalizeLoadedRoom(room: SerializableRoom, version: number): SerializableRoom {
  room.version = version;
  room.settings = mergeRoomSettings(DEFAULT_ROOM_SETTINGS, room.settings ?? {});
  for (const p of Object.values(room.players ?? {})) {
    if (p.isHost) p.isReady = true;
    p.customAvatarUrl = safeCustomAvatarUrl(p.customAvatarUrl);
    p.level =
      typeof p.level === 'number' && Number.isFinite(p.level) && p.level >= 1
        ? Math.floor(p.level)
        : undefined;
    if (!isValidTeamId(p.team)) p.team = undefined;
    if (typeof p.bestStreak !== 'number') p.bestStreak = 0;
    if (typeof p.jokersUsedCount !== 'number') p.jokersUsedCount = 0;
    if (typeof p.closestSaveMs !== 'number') p.closestSaveMs = undefined;
    if (!Array.isArray(p.jokers)) p.jokers = [];
    if (typeof p.extraTurnsOwed !== 'number') p.extraTurnsOwed = 0;
    if (typeof p.doublePointsActive !== 'boolean') p.doublePointsActive = false;
    if (typeof p.timePenaltyMs !== 'number') p.timePenaltyMs = 0;
  }
  if (room.settings.teamMode && room.phase === 'LOBBY') {
    autoBalanceUnassignedTeams(Object.values(room.players ?? {}));
  }
  return room;
}

function getTeamMembers(room: SerializableRoom, team: TeamId): SerializablePlayer[] {
  return room.playerOrder
    .map((id) => room.players[id])
    .filter((p): p is SerializablePlayer => Boolean(p) && !p.isSpectator && p.team === team);
}

function getAliveTeamIds(room: SerializableRoom): TeamId[] {
  if (!room.teams) return [];
  const alive: TeamId[] = [];
  for (const id of ['A', 'B'] as TeamId[]) {
    if (room.teams[id].lives > 0 && getTeamMembers(room, id).length > 0) {
      alive.push(id);
    }
  }
  return alive;
}

function canPlayerActOnTurn(room: SerializableRoom, player: SerializablePlayer): boolean {
  if (room.phase !== 'PLAYING' || player.eliminated || player.isSpectator) return false;
  if (room.settings.teamMode && room.activeTeam) {
    return player.team === room.activeTeam;
  }
  return room.activePlayerId === player.id;
}

function getParticipantCount(room: SerializableRoom): number {
  return Object.values(room.players).filter((p) => !p.isSpectator).length;
}

function getAlivePlayers(room: SerializableRoom): SerializablePlayer[] {
  return room.playerOrder
    .map((id) => room.players[id])
    .filter((p): p is SerializablePlayer => Boolean(p) && !p.eliminated && !p.isSpectator);
}

function isPlayerSafeThisRound(room: SerializableRoom, player: SerializablePlayer): boolean {
  return room.currentRound > 0 && player.safeForPromptRound === room.currentRound;
}

function getEligiblePlayers(room: SerializableRoom): SerializablePlayer[] {
  return getAlivePlayers(room).filter((p) => !isPlayerSafeThisRound(room, p));
}

function pickNextAliveId(room: SerializableRoom): string | null {
  const eligible = getEligiblePlayers(room);
  if (eligible.length === 0) return null;
  if (!room.activePlayerId) return eligible[0].id;
  const idx = room.playerOrder.indexOf(room.activePlayerId);
  for (let offset = 1; offset <= room.playerOrder.length; offset++) {
    const cid = room.playerOrder[(idx + offset) % room.playerOrder.length];
    const c = room.players[cid];
    if (c && !c.eliminated && !c.isSpectator && !isPlayerSafeThisRound(room, c)) return c.id;
  }
  return eligible[0].id;
}

function getAliveOrderedIdsAfter(room: SerializableRoom, afterId: string): string[] {
  const total = room.playerOrder.length;
  if (total === 0) return [];
  const startIdx = Math.max(0, room.playerOrder.indexOf(afterId));
  const ids: string[] = [];
  for (let offset = 1; offset <= total; offset++) {
    const cid = room.playerOrder[(startIdx + offset) % total];
    const c = room.players[cid];
    if (c && !c.eliminated && !c.isSpectator && !isPlayerSafeThisRound(room, c) && cid !== afterId) {
      ids.push(cid);
    }
  }
  return ids;
}

function advanceAfterTurnCompletedSync(
  room: SerializableRoom,
  actingPlayerId: string,
  now: number,
  viaPass = false
): void {
  const participants = getParticipantCount(room);

  if (room.roundStage === 'FINAL_CHECK') {
    room.finalCheckPendingIds = (room.finalCheckPendingIds ?? []).filter((id) => {
      if (id === actingPlayerId) return false;
      const p = room.players[id];
      return Boolean(p) && !p.eliminated && !p.isSpectator && !isPlayerSafeThisRound(room, p);
    });

    if (room.finalCheckPendingIds.length > 0) {
      startTurnOnRoom(room, now, room.finalCheckPendingIds[0]);
      return;
    }

    const alive = getAlivePlayers(room);
    if ((participants >= 2 && alive.length <= 1) || alive.length === 0) {
      finishMatchSync(room, 'last_standing');
    } else if (!advancePromptOnRoom(room)) {
      finishMatchSync(room, 'rounds_finished');
    } else {
      startTurnOnRoom(room, now);
    }
    return;
  }

  const alive = getAlivePlayers(room);
  if (alive.length === 0 || (participants >= 2 && alive.length <= 1)) {
    finishMatchSync(room, 'last_standing');
    return;
  }

  const eligible = getEligiblePlayers(room);
  if (eligible.length === 0) {
    if (!advancePromptOnRoom(room)) {
      finishMatchSync(room, 'rounds_finished');
    } else {
      startTurnOnRoom(room, now);
    }
    return;
  }

  if (participants >= 2 && eligible.length === 1) {
    if (eligible[0].id === actingPlayerId) {
      if (!advancePromptOnRoom(room)) {
        finishMatchSync(room, 'rounds_finished');
      } else {
        startTurnOnRoom(room, now);
      }
      return;
    }
    room.roundStage = 'FINAL_CHECK';
    room.finalCheckPendingIds = [eligible[0].id];
    startTurnOnRoom(room, now, eligible[0].id);
    return;
  }

  if (viaPass && eligible.length === 1) {
    if (!advancePromptOnRoom(room)) {
      finishMatchSync(room, 'rounds_finished');
    } else {
      startTurnOnRoom(room, now);
    }
    return;
  }

  startTurnOnRoom(room, now);
}

function startTeamTurnOnRoom(
  room: SerializableRoom,
  now = Date.now(),
  forcedTeam?: TeamId
): void {
  if (!room.teams) {
    room.teams = createInitialTeams(room.settings.startingLives);
  }
  const aliveTeams = getAliveTeamIds(room);
  if (aliveTeams.length <= 1) {
    room.winningTeam = aliveTeams[0];
    finishMatchSync(room, 'last_standing');
    return;
  }
  let nextTeam: TeamId;
  if (forcedTeam && aliveTeams.includes(forcedTeam)) {
    nextTeam = forcedTeam;
  } else if (room.activeTeam) {
    const opp = otherTeamId(room.activeTeam);
    nextTeam = aliveTeams.includes(opp) ? opp : aliveTeams[0];
  } else {
    nextTeam = 'A';
  }
  const team = room.teams[nextTeam];
  const members = getTeamMembers(room, nextTeam);
  const baseTurnMs = room.settings.turnDurationSec * 1000;
  const penaltyMs = Math.max(0, team.timePenaltyMs || 0);
  if (penaltyMs > 0) team.timePenaltyMs = 0;
  const turnMs =
    penaltyMs > 0 ? Math.max(MIN_TURN_AFTER_PENALTY_MS, baseTurnMs - penaltyMs) : baseTurnMs;

  room.activeTeam = nextTeam;
  room.activePlayerId = members[0]?.id ?? null;
  room.turnNumber += 1;
  if (team.inkedTurn === -1) {
    team.inkedTurn = room.turnNumber;
  }
  room.phase = 'PLAYING';
  room.typingPreview = undefined;
  room.turnDurationMs = turnMs;
  room.turnEndsAt = now + turnMs;
  room.pausedRemainingMs = undefined;
  room.teamTimeoutEndsAt = undefined;
  room.teamTimeoutByTeam = undefined;

  for (const p of Object.values(room.players)) {
    if (p.isSpectator || p.eliminated) {
      p.roundStatus = 'ausgeschieden';
    } else if (p.team === nextTeam) {
      p.roundStatus = 'aktiv';
      p.wrongAttemptsThisRound = 0;
    } else {
      p.roundStatus = 'wartend';
    }
  }
  room.updatedAt = now;
}

function advanceAfterTeamTurnSync(
  room: SerializableRoom,
  actingTeam: TeamId,
  now: number
): void {
  const opp = otherTeamId(actingTeam);
  if (room.roundStage === 'FINAL_CHECK') {
    const aliveTeams = getAliveTeamIds(room);
    if (aliveTeams.length <= 1) {
      room.winningTeam = aliveTeams[0];
      finishMatchSync(room, 'last_standing');
      return;
    }
    if (!advancePromptOnRoom(room)) {
      finishMatchSync(room, 'rounds_finished');
      return;
    }
    startTeamTurnOnRoom(room, now, opp);
    return;
  }
  startTeamTurnOnRoom(room, now, opp);
}

function startTurnOnRoom(
  room: SerializableRoom,
  now = Date.now(),
  forcedNextId?: string
): void {
  if (room.settings.teamMode) {
    const forcedTeam =
      forcedNextId && isValidTeamId(forcedNextId)
        ? forcedNextId
        : forcedNextId
          ? room.players[forcedNextId]?.team
          : undefined;
    startTeamTurnOnRoom(room, now, forcedTeam);
    return;
  }

  room.roundStage = room.roundStage ?? 'NORMAL';
  room.finalCheckPendingIds = (room.finalCheckPendingIds ?? []).filter((id) => {
    const p = room.players[id];
    return Boolean(p) && !p.eliminated && !p.isSpectator && !isPlayerSafeThisRound(room, p);
  });

  const alive = getAlivePlayers(room);
  const participants = getParticipantCount(room);
  if (
    room.roundStage !== 'FINAL_CHECK' &&
    (alive.length === 0 || (participants >= 2 && alive.length <= 1))
  ) {
    finishMatchSync(room, 'last_standing');
    return;
  }

  const forced = forcedNextId ? room.players[forcedNextId] : undefined;
  let nextId =
    forced && !forced.eliminated && !forced.isSpectator && !isPlayerSafeThisRound(room, forced)
      ? forced.id
      : room.roundStage === 'FINAL_CHECK' && room.finalCheckPendingIds.length > 0
        ? room.finalCheckPendingIds[0]
        : pickNextAliveId(room);

  if (!nextId && advancePromptOnRoom(room)) {
    nextId = pickNextAliveId(room);
  }

  if (!nextId) {
    finishMatchSync(room, 'rounds_finished');
    return;
  }

  const nextPlayer = room.players[nextId];
  const baseTurnMs = room.settings.turnDurationSec * 1000;
  const penaltyMs = nextPlayer?.timePenaltyMs ? Math.max(0, nextPlayer.timePenaltyMs) : 0;
  if (nextPlayer && penaltyMs > 0) {
    nextPlayer.timePenaltyMs = 0;
  }
  const turnMs =
    penaltyMs > 0 ? Math.max(MIN_TURN_AFTER_PENALTY_MS, baseTurnMs - penaltyMs) : baseTurnMs;
  if (room.activePlayerId && room.activePlayerId !== nextId) {
    room.previousActivePlayerId = room.activePlayerId;
  }
  room.activePlayerId = nextId;
  room.turnNumber += 1;
  if (nextPlayer && nextPlayer.inkedTurn === -1) {
    nextPlayer.inkedTurn = room.turnNumber;
  }
  room.phase = 'PLAYING';
  room.typingPreview = undefined;
  room.turnDurationMs = turnMs;
  room.turnEndsAt = now + turnMs;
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
  room.typingPreview = undefined;
  room.usedWordsInRound = [];
  for (const p of Object.values(room.players)) {
    p.myAcceptedInPrompt = [];
  }
  return true;
}

async function recordMatchIfFinished(room: SerializableRoom): Promise<void> {
  const participants = Object.values(room.players).filter((p) => !p.isSpectator);
  const sorted = sortPlayersForRanking(
    participants.length > 0 ? participants : Object.values(room.players),
    room.winnerId
  );
  const winner = sorted[0];
  const isTeam = Boolean(room.settings.teamMode && room.winningTeam);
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
        isWinner: isTeam ? p.team === room.winningTeam : p.id === winner?.id,
      })),
    });
    await recordAccountMatchOutcome({
      teamMode: isTeam,
      winningTeam: room.winningTeam,
      participants: sorted.map((p) => ({
        accountId: p.accountId,
        team: p.team,
        isWinner: isTeam ? p.team === room.winningTeam : p.id === winner?.id,
        eliminated: p.eliminated,
        score: p.score,
        depthMeters: p.depthMeters,
        correctWordsTotal: p.correctWordsTotal,
        krillionCount: p.krillionCount,
        bestStreak: p.bestStreak ?? p.streak ?? 0,
        jokersUsedCount: p.jokersUsedCount ?? 0,
        closestSaveMs: p.closestSaveMs,
      })),
    });
  }
}

function finishMatchSync(room: SerializableRoom, reason?: MatchWinReason): void {
  room.phase = 'GAME_OVER';
  room.turnEndsAt = undefined;
  room.turnDurationMs = undefined;
  room.countdownEndsAt = undefined;
  room.pausedRemainingMs = undefined;
  room.teamTimeoutEndsAt = undefined;
  room.teamTimeoutByTeam = undefined;
  room.typingPreview = undefined;
  room.activePlayerId = null;

  const participants = Object.values(room.players).filter((p) => !p.isSpectator);
  if (room.settings.teamMode && room.teams) {
    if (!room.winningTeam) {
      const tA = room.teams.A;
      const tB = room.teams.B;
      if (tA.lives <= 0 && tB.lives > 0) room.winningTeam = 'B';
      else if (tB.lives <= 0 && tA.lives > 0) room.winningTeam = 'A';
      else if (tA.score !== tB.score) room.winningTeam = tA.score > tB.score ? 'A' : 'B';
      else room.winningTeam = tA.lives >= tB.lives ? 'A' : 'B';
    }
    const aliveTeams = getAliveTeamIds(room);
    room.winReason =
      reason ?? room.winReason ?? (aliveTeams.length <= 1 ? 'last_standing' : 'rounds_finished');
    if (!room.winnerId && room.winningTeam) {
      const winMembers = getTeamMembers(room, room.winningTeam).sort((a, b) => b.score - a.score);
      room.winnerId = winMembers[0]?.id;
    }
    room.activeTeam = null;
    room.updatedAt = Date.now();
    return;
  }

  const alive = getAlivePlayers(room);
  room.winReason =
    reason ??
    room.winReason ??
    (participants.length >= 2 && alive.length <= 1 ? 'last_standing' : 'rounds_finished');

  if (!room.winnerId) {
    const sorted = sortPlayersForRanking(
      participants.length > 0 ? participants : Object.values(room.players)
    );
    room.winnerId = sorted[0]?.id;
  }
  room.updatedAt = Date.now();
}

function advanceTimersSync(room: SerializableRoom): boolean {
  const now = Date.now();
  let changed = false;

  if (
    room.phase === 'PAUSED' &&
    room.teamTimeoutEndsAt &&
    now >= room.teamTimeoutEndsAt
  ) {
    const remaining = Math.max(1500, room.pausedRemainingMs ?? room.settings.turnDurationSec * 1000);
    room.teamTimeoutEndsAt = undefined;
    room.teamTimeoutByTeam = undefined;
    room.pausedRemainingMs = undefined;
    room.turnEndsAt = now + remaining;
    room.phase = 'PLAYING';
    room.updatedAt = now;
    changed = true;
  }

  if (room.phase === 'COUNTDOWN' && room.countdownEndsAt && now >= room.countdownEndsAt) {
    room.phase = 'PLAYING';
    room.countdownEndsAt = undefined;
    startTurnOnRoom(room, now);
    changed = true;
  }

  if (room.phase === 'PLAYING' && room.turnEndsAt && now >= room.turnEndsAt) {
    room.roundStage = room.roundStage ?? 'NORMAL';
    room.finalCheckPendingIds = room.finalCheckPendingIds ?? [];
    room.typingPreview = undefined;

    if (room.settings.teamMode && room.teams && room.activeTeam) {
      const teamId = room.activeTeam;
      const team = room.teams[teamId];
      const opp = otherTeamId(teamId);
      team.lives = Math.max(0, team.lives - 1);
      team.extraTurnsOwed = 0;
      const members = getTeamMembers(room, teamId);
      for (const m of members) m.streak = 0;
      const isOut = team.lives <= 0;
      if (isOut) {
        for (const m of members) {
          m.eliminated = true;
          m.roundStatus = 'ausgeschieden';
        }
      } else if (members.length > 0) {
        const pick = members[Math.floor(Math.random() * members.length)];
        pick.jokers = pick.jokers ?? [];
        const catchUp = maybeAwardJokerOnLifeLost({
          enableJokers: Boolean(room.settings.enableJokers),
          currentJokers: pick.jokers,
          livesRemaining: team.lives,
          participantCount: getParticipantCount(room),
          teamMode: true,
          now,
        });
        if (catchUp) pick.jokers.push(catchUp);
      }
      room.lastTurnEvent = {
        id: room.eventCounter++,
        type: isOut ? 'eliminated' : 'life_lost',
        playerId: room.activePlayerId ?? teamId,
        playerName: team.name,
        remainingLives: team.lives,
      };
      if (isOut) {
        room.winningTeam = opp;
        finishMatchSync(room, 'last_standing');
      } else if (room.roundStage === 'NORMAL') {
        room.roundStage = 'FINAL_CHECK';
        startTeamTurnOnRoom(room, now, opp);
      } else if (!advancePromptOnRoom(room)) {
        finishMatchSync(room, 'rounds_finished');
      } else {
        startTeamTurnOnRoom(room, now, opp);
      }
      return true;
    }

    const active = room.activePlayerId ? room.players[room.activePlayerId] : undefined;
    if (active) {
      active.lives = Math.max(0, active.lives - 1);
      active.streak = 0;
      active.extraTurnsOwed = 0;
      const isOut = active.lives <= 0;
      if (isOut) {
        active.eliminated = true;
        active.roundStatus = 'ausgeschieden';
      } else {
        active.jokers = active.jokers ?? [];
        const catchUp = maybeAwardJokerOnLifeLost({
          enableJokers: Boolean(room.settings.enableJokers),
          currentJokers: active.jokers,
          livesRemaining: active.lives,
          participantCount: getParticipantCount(room),
          now,
        });
        if (catchUp) active.jokers.push(catchUp);
      }
      room.lastTurnEvent = {
        id: room.eventCounter++,
        type: isOut ? 'eliminated' : 'life_lost',
        playerId: active.id,
        playerName: active.name,
        remainingLives: active.lives,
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

  const maxRetries = type === 'typing_preview' ? 0 : MAX_CAS_RETRIES;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const loaded = await loadRoomStateWithVersion(code);
    if (!loaded) {
      return { expired: true, error: 'Raum existiert nicht mehr.' };
    }

    const room = normalizeLoadedRoom(JSON.parse(loaded.json) as SerializableRoom, loaded.version);
    const prevPhase = room.phase;
    let timerChanged = advanceTimersSync(room);

    const player = room.players[params.playerId];
    if (!player) {
      if (timerChanged) {
        const nextVer = loaded.version + 1;
        room.version = nextVer;
        room.updatedAt = Date.now();
        const ok = await compareAndSwapRoomStateJson(
          code,
          loaded.version,
          nextVer,
          JSON.stringify(room)
        );
        if (ok && prevPhase !== 'GAME_OVER' && room.phase === 'GAME_OVER' && room.turnNumber > 0) {
          await recordMatchIfFinished(room);
        }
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
          if (nextHost) {
            nextHost.isHost = true;
            nextHost.isReady = true;
          }
        }
        if (room.settings.teamMode && (room.phase === 'PLAYING' || room.phase === 'PAUSED')) {
          const aliveTeams = getAliveTeamIds(room);
          if (aliveTeams.length <= 1) {
            room.winningTeam = aliveTeams[0];
            finishMatchSync(room, 'last_standing');
          } else if (wasActive && room.activeTeam) {
            room.activePlayerId = getTeamMembers(room, room.activeTeam)[0]?.id ?? null;
          }
          break;
        }
        if (wasActive) {
          room.typingPreview = undefined;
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

      case 'update_profile': {
        const verified = params.action.authToken
          ? await resolveVerifiedAccountProfile(params.action.authToken)
          : null;
        if (verified && applyVerifiedCosmetics(player, verified)) {
          mutated = true;
        }
        if (typeof params.action.name === 'string') {
          const clean = sanitizeName(params.action.name);
          if (clean && clean !== player.name) {
            player.name = clean;
            mutated = true;
          }
        }
        const validColor = pickValidColor(params.action.color);
        if (validColor && validColor !== player.color) {
          player.color = validColor;
          mutated = true;
        }
        const validAvatar = pickValidAvatar(params.action.avatar, verified);
        if (validAvatar && validAvatar !== player.avatar) {
          player.avatar = validAvatar;
          mutated = true;
        }
        break;
      }

      case 'toggle_ready':
        if (room.phase === 'LOBBY' && !player.isHost) {
          player.isReady = !player.isReady;
          mutated = true;
        }
        break;

      case 'set_team': {
        if (room.phase !== 'LOBBY') {
          error = 'Teams können nur in der Lobby gewechselt werden.';
          break;
        }
        if (!room.settings.teamMode) {
          error = 'Teammodus ist nicht aktiviert.';
          break;
        }
        const nextTeam = params.action.team;
        if (!isValidTeamId(nextTeam)) {
          error = 'Ungültiges Team.';
          break;
        }
        const targetId =
          typeof params.action.targetPlayerId === 'string' && params.action.targetPlayerId
            ? params.action.targetPlayerId
            : player.id;
        if (targetId !== player.id && !player.isHost) {
          error = 'Nur der Host kann andere Spieler verschieben.';
          break;
        }
        const target = room.players[targetId];
        if (!target) {
          error = 'Spieler nicht gefunden.';
          break;
        }
        if (target.team !== nextTeam) {
          target.team = nextTeam;
          mutated = true;
        }
        break;
      }

      case 'team_timeout': {
        if (!room.settings.teamMode || !room.teams) {
          error = 'Team-Auszeit ist nur im Teammodus verfügbar.';
          break;
        }
        if (room.phase !== 'PLAYING' || player.isSpectator || !player.team) {
          error = 'Auszeit nur während des laufenden Spiels möglich.';
          break;
        }
        const team = room.teams[player.team];
        if (!team || team.timeoutsRemaining <= 0) {
          error = 'Euer Team hat seine Auszeit bereits verbraucht.';
          break;
        }
        team.timeoutsRemaining -= 1;
        room.pausedRemainingMs = Math.max(1500, (room.turnEndsAt ?? now) - now);
        room.turnEndsAt = undefined;
        room.typingPreview = undefined;
        room.phase = 'PAUSED';
        room.teamTimeoutEndsAt = now + TEAM_TIMEOUT_MS;
        room.teamTimeoutByTeam = team.id;
        room.lastTurnEvent = {
          id: room.eventCounter++,
          type: 'team_timeout',
          playerId: player.id,
          playerName: team.name,
          message: `${team.name} nimmt eine 30s-Auszeit zum Besprechen!`,
        };
        mutated = true;
        break;
      }

      case 'update_settings': {
        if (!player.isHost) {
          error = 'Nur der Host darf Einstellungen ändern.';
          break;
        }
        if (room.phase !== 'LOBBY') {
          error = 'Einstellungen nur in der Lobby änderbar.';
          break;
        }
        const nextSettings = mergeRoomSettings(
          room.settings,
          (params.action.settings as Partial<RoomSettings>) ?? {}
        );
        room.settings = nextSettings;
        if (nextSettings.teamMode) {
          autoBalanceUnassignedTeams(Object.values(room.players));
        }
        mutated = true;
        break;
      }

      case 'start_game': {
        if (!player.isHost) {
          error = 'Nur der Host kann starten.';
          break;
        }
        if (room.phase !== 'LOBBY') {
          error = 'Das Spiel läuft bereits.';
          break;
        }
        const allPlayers = Object.values(room.players);
        if (room.settings.teamMode) {
          if (allPlayers.length < MIN_TEAM_PLAYERS) {
            error = `Für eine Teamrunde müssen mindestens ${MIN_TEAM_PLAYERS} Spieler in der Lobby sein.`;
            break;
          }
          autoBalanceUnassignedTeams(allPlayers);
          const countA = allPlayers.filter((p) => p.team === 'A').length;
          const countB = allPlayers.filter((p) => p.team === 'B').length;
          if (countA === 0 || countB === 0) {
            error = 'In beiden Teams muss mindestens 1 Spieler sein.';
            break;
          }
        }
        const unready = getUnreadyLobbyPlayers(allPlayers);
        if (unready.length > 0) {
          error = formatNotReadyError(unready);
          break;
        }
        const prompts = selectPromptsForMatch({
          ...room.settings,
          totalRounds: Math.max(room.settings.totalRounds, 50),
        });
        room.promptIds = prompts.map((p) => p.id);
        room.customPromptList = prompts.filter((p) => p.category === 'eigene');
        room.currentRound = 1;
        room.turnNumber = 0;
        room.turnsOnCurrentPrompt = 0;
        room.roundStage = 'NORMAL';
        room.finalCheckPendingIds = [];
        room.usedWordsInRound = [];
        room.lastTurnEvent = undefined;
        room.typingPreview = undefined;
        room.winnerId = undefined;
        room.winReason = undefined;
        room.winningTeam = undefined;
        room.activeTeam = null;
        room.teamTimeoutEndsAt = undefined;
        room.teamTimeoutByTeam = undefined;
        room.teams = room.settings.teamMode
          ? createInitialTeams(room.settings.startingLives)
          : undefined;
        room.activePlayerId = null;

        for (const p of allPlayers) {
          p.lives = room.settings.startingLives;
          p.maxLives = room.settings.startingLives;
          p.eliminated = false;
          p.isSpectator = false;
          p.score = 0;
          p.depthMeters = 0;
          p.streak = 0;
          p.bestStreak = 0;
          p.jokersUsedCount = 0;
          p.closestSaveMs = undefined;
          p.roundStatus = 'wartend';
          p.wrongAttemptsThisRound = 0;
          p.correctWordsTotal = 0;
          p.krillionCount = 0;
          p.lastWord = undefined;
          p.bestSingleWord = undefined;
          p.myAcceptedInPrompt = [];
          p.jokers = [];
          p.safeForPromptRound = undefined;
          p.extraTurnsOwed = 0;
          p.doublePointsActive = false;
          p.timePenaltyMs = 0;
          p.inkedTurn = undefined;
        }
        room.previousActivePlayerId = null;

        room.phase = 'COUNTDOWN';
        room.countdownEndsAt = now + 2500;
        room.turnEndsAt = undefined;
        room.turnDurationMs = undefined;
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
          room.typingPreview = undefined;
          room.teamTimeoutEndsAt = undefined;
          room.teamTimeoutByTeam = undefined;
          room.phase = 'PAUSED';
          mutated = true;
        }
        break;

      case 'resume_game': {
        const canResumeTimeout = Boolean(
          room.teamTimeoutByTeam && player.team === room.teamTimeoutByTeam
        );
        if (!player.isHost && !canResumeTimeout) {
          error = 'Nur Host oder das pausierende Team';
          break;
        }
        if (room.phase === 'PAUSED' && room.pausedRemainingMs) {
          room.turnEndsAt = now + room.pausedRemainingMs;
          room.pausedRemainingMs = undefined;
          room.teamTimeoutEndsAt = undefined;
          room.teamTimeoutByTeam = undefined;
          room.phase = 'PLAYING';
          mutated = true;
        }
        break;
      }

      case 'end_round_early':
        if (!player.isHost) {
          error = 'Nur Host';
          break;
        }
        if (room.phase === 'PLAYING' || room.phase === 'PAUSED') {
          if (!advancePromptOnRoom(room)) {
            finishMatchSync(room, 'rounds_finished');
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
        finishMatchSync(room, 'ended_by_host');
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
        room.activeTeam = null;
        room.teams = undefined;
        room.winningTeam = undefined;
        room.teamTimeoutEndsAt = undefined;
        room.teamTimeoutByTeam = undefined;
        room.usedWordsInRound = [];
        room.lastTurnEvent = undefined;
        room.typingPreview = undefined;
        room.winnerId = undefined;
        room.winReason = undefined;
        room.turnEndsAt = undefined;
        room.turnDurationMs = undefined;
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
          p.bestStreak = 0;
          p.jokersUsedCount = 0;
          p.closestSaveMs = undefined;
          p.roundStatus = 'wartend';
          p.wrongAttemptsThisRound = 0;
          p.lastWord = undefined;
          p.myAcceptedInPrompt = [];
          p.jokers = [];
          p.safeForPromptRound = undefined;
          p.extraTurnsOwed = 0;
          p.doublePointsActive = false;
          p.timePenaltyMs = 0;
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
          if (room.settings.teamMode && (room.phase === 'PLAYING' || room.phase === 'PAUSED')) {
            const aliveTeams = getAliveTeamIds(room);
            if (aliveTeams.length <= 1) {
              room.winningTeam = aliveTeams[0];
              finishMatchSync(room, 'last_standing');
            } else if (wasActive && room.activeTeam) {
              room.activePlayerId = getTeamMembers(room, room.activeTeam)[0]?.id ?? null;
            }
          } else if (wasActive) {
            room.typingPreview = undefined;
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
        if (!canPlayerActOnTurn(room, player)) {
          wordFeedback = {
            accepted: false,
            word: rawWord,
            normalizedWord: rawWord,
            rarityTier: 'ungueltig',
            points: 0,
            depthMeters: 0,
            reason: room.settings.teamMode
              ? 'Dein Team ist gerade nicht am Zug!'
              : 'Du bist gerade nicht am Zug!',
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
          !canPlayerActOnTurn(room, player) ||
          room.turnNumber !== submittedTurnNumber
        ) {
          break;
        }

        if (!result.accepted) {
          player.wrongAttemptsThisRound += 1;
          wordFeedback = result;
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
          if (advanceTimersSync(room)) {
            timerChanged = true;
          }
          break;
        }

        pendingWordStat = {
          playerId: player.id,
          playerName: player.name,
          result,
        };

        const activeTeamObj =
          room.settings.teamMode && room.teams && player.team
            ? room.teams[player.team]
            : undefined;
        const wasDoubled = Boolean(player.doublePointsActive || activeTeamObj?.doublePointsActive);
        if (wasDoubled) {
          player.doublePointsActive = false;
          if (activeTeamObj) activeTeamObj.doublePointsActive = false;
        }
        const finalPoints = wasDoubled ? result.points * 2 : result.points;
        const finalDepthDelta = finalPoints * 10;
        const finalResult: WordValidationResult = wasDoubled
          ? {
              ...result,
              points: finalPoints,
              depthMeters: finalDepthDelta,
              reason: `${result.reason} (2× Tiefe!)`,
            }
          : result;

        room.typingPreview = undefined;
        room.usedWordsInRound.push({
          word: finalResult.normalizedWord,
          playerId: player.id,
          playerName: player.name,
          playerColor: player.color,
          points: finalPoints,
          tier: finalResult.rarityTier,
        });

        player.score += finalPoints;
        player.depthMeters = player.score * 10;
        if (activeTeamObj) {
          activeTeamObj.score += finalPoints;
          activeTeamObj.depthMeters = activeTeamObj.score * 10;
        }
        player.streak = (player.streak ?? 0) + 1;
        if (player.streak > (player.bestStreak ?? 0)) {
          player.bestStreak = player.streak;
        }
        if (typeof room.turnEndsAt === 'number') {
          const remainingAtAccept = Math.max(0, room.turnEndsAt - Date.now());
          if (player.closestSaveMs === undefined || remainingAtAccept < player.closestSaveMs) {
            player.closestSaveMs = remainingAtAccept;
          }
        }
        player.correctWordsTotal += 1;
        if (finalResult.rarityTier === 'krillion') player.krillionCount += 1;
        player.lastWord = {
          word: finalResult.normalizedWord,
          points: finalPoints,
          tier: finalResult.rarityTier,
        };
        if (!player.bestSingleWord || finalPoints > player.bestSingleWord.points) {
          player.bestSingleWord = {
            word: finalResult.normalizedWord,
            points: finalPoints,
            tier: finalResult.rarityTier,
          };
        }
        player.myAcceptedInPrompt.push({
          word: finalResult.normalizedWord,
          points: finalPoints,
          depthMeters: finalDepthDelta,
          tier: finalResult.rarityTier,
          reason: finalResult.reason,
        });

        player.jokers = player.jokers ?? [];
        const awarded = maybeAwardJokerOnAcceptedWord({
          enableJokers: Boolean(room.settings.enableJokers),
          currentJokers: player.jokers,
          tier: finalResult.rarityTier,
          lives: activeTeamObj ? activeTeamObj.lives : player.lives,
          participantCount: getParticipantCount(room),
          teamMode: Boolean(room.settings.teamMode),
        });
        if (awarded) player.jokers.push(awarded);

        room.turnsOnCurrentPrompt += 1;
        room.lastTurnEvent = {
          id: room.eventCounter++,
          type: 'accepted',
          playerId: player.id,
          playerName: player.name,
          word: finalResult.normalizedWord,
          points: finalPoints,
          tier: finalResult.rarityTier,
          autoCorrectedFrom: finalResult.autoCorrectedFrom,
          wasDoubled,
        };

        const doneNow = Date.now();
        const targetDepth = room.settings.targetDepthMeters;
        if (activeTeamObj) {
          if (targetDepth > 0 && activeTeamObj.depthMeters >= targetDepth) {
            room.winningTeam = activeTeamObj.id;
            room.winnerId = player.id;
            finishMatchSync(room, 'depth_reached');
          } else if (activeTeamObj.extraTurnsOwed > 0) {
            activeTeamObj.extraTurnsOwed -= 1;
            startTeamTurnOnRoom(room, doneNow, activeTeamObj.id);
          } else {
            advanceAfterTeamTurnSync(room, activeTeamObj.id, doneNow);
          }
        } else if (targetDepth > 0 && player.depthMeters >= targetDepth) {
          room.winnerId = player.id;
          finishMatchSync(room, 'depth_reached');
        } else if ((player.extraTurnsOwed ?? 0) > 0 && !isPlayerSafeThisRound(room, player)) {
          player.extraTurnsOwed = (player.extraTurnsOwed ?? 1) - 1;
          startTurnOnRoom(room, doneNow, player.id);
        } else {
          advanceAfterTurnCompletedSync(room, player.id, doneNow, false);
        }

        wordFeedback = finalResult;
        mutated = true;
        break;
      }

      case 'typing_preview': {
        if (!canPlayerActOnTurn(room, player)) break;
        const text = sanitizeTypingText(params.action.text);
        const prev = room.typingPreview;
        if (!prev || prev.playerId !== player.id || prev.turnNumber !== room.turnNumber || prev.text !== text) {
          room.typingPreview = {
            playerId: player.id,
            playerName: player.name,
            text,
            turnNumber: room.turnNumber,
            updatedAt: now,
          };
          mutated = true;
        }
        break;
      }

      case 'use_joker': {
        if (!room.settings.enableJokers) {
          error = 'Joker sind in dieser Runde deaktiviert.';
          break;
        }
        if (room.phase !== 'PLAYING') {
          error = 'Joker können nur während eines laufenden Zugs eingesetzt werden.';
          break;
        }
        if (player.eliminated || player.isSpectator) {
          error = 'Ausgeschiedene Spieler können keine Joker nutzen.';
          break;
        }
        player.jokers = player.jokers ?? [];
        const jokerId = String(params.action.jokerId || '');
        const idx = player.jokers.findIndex((j) => j.id === jokerId);
        if (idx === -1) {
          error = 'Dieser Joker wurde bereits eingesetzt.';
          break;
        }
        const joker = player.jokers[idx];
        const jokerType: JokerType = joker.type;
        if (room.settings.teamMode && room.teams && player.team) {
          const ownTeam = room.teams[player.team];
          const oppId = otherTeamId(player.team);
          const oppTeam = room.teams[oppId];
          const isTeamTurn = room.activeTeam === player.team;
          if (jokerType === 'reverse_order' || jokerType === 'safe_round' || jokerType === 'chaos_shuffle') {
            error = 'Dieser Joker ist in Teamrunden nicht verfügbar.';
            break;
          }
          if (
            (jokerType === 'skip_pass' ||
              jokerType === 'hot_potato' ||
              jokerType === 'boomerang' ||
              jokerType === 'swap_prompt' ||
              jokerType === 'extra_time' ||
              jokerType === 'time_freeze' ||
              jokerType === 'lucky_dip') &&
            !isTeamTurn
          ) {
            error = 'Diesen Joker kannst du nur einsetzen, wenn dein Team dran ist.';
            break;
          }
          if (jokerType === 'swap_prompt' && getPromptPool(room).length <= 1) {
            error = 'Keine andere Frage zum Tauschen verfügbar.';
            break;
          }
          if (jokerType === 'extra_life' && ownTeam.lives >= MAX_PLAYER_LIVES) {
            error = `Euer Team hat bereits ${MAX_PLAYER_LIVES} Leben.`;
            break;
          }
          if (jokerType === 'double_points' && ownTeam.doublePointsActive) {
            error = '2× Tiefe ist für euer Team bereits aktiv!';
            break;
          }
          if (jokerType === 'double_turn' && oppTeam.extraTurnsOwed >= 1) {
            error = `${oppTeam.name} ist schon im Doppelzug.`;
            break;
          }
          if (
            jokerType === 'ink_cloud' &&
            (oppTeam.inkedTurn === -1 || oppTeam.inkedTurn === room.turnNumber)
          ) {
            error = `${oppTeam.name} steckt bereits in einer Tintenwolke.`;
            break;
          }
          const activeRemaining = room.turnEndsAt ? Math.max(0, room.turnEndsAt - now) : 0;
          if (jokerType === 'time_pressure') {
            if (room.activeTeam === oppId && activeRemaining <= MIN_TURN_AFTER_PENALTY_MS) {
              error = `${oppTeam.name} hat kaum noch Zeit übrig.`;
              break;
            }
            if (room.activeTeam !== oppId && oppTeam.timePenaltyMs > 0) {
              error = `${oppTeam.name} steht bereits unter Zeitdruck.`;
              break;
            }
          }
          if (jokerType === 'point_steal' && oppTeam.score <= 0) {
            error = `${oppTeam.name} hat noch keine Tiefe zum Klauen.`;
            break;
          }
          if (jokerType === 'robin_hood' && oppTeam.score <= ownTeam.score) {
            error = `${oppTeam.name} liegt nicht in Führung.`;
            break;
          }
          const enemyWithJokers =
            jokerType === 'joker_heist'
              ? Object.values(room.players).filter(
                  (p) => p.team === oppId && !p.isSpectator && !p.eliminated && (p.jokers?.length ?? 0) > 0
                )
              : [];
          if (jokerType === 'joker_heist' && enemyWithJokers.length === 0) {
            error = 'Niemand im gegnerischen Team hat gerade einen Joker.';
            break;
          }
          if (jokerType === 'earthquake' && oppTeam.score <= 0) {
            error = `${oppTeam.name} hat noch keine Tiefe.`;
            break;
          }
          player.jokers.splice(idx, 1);
          player.jokersUsedCount = (player.jokersUsedCount ?? 0) + 1;
          let stolenFrom: SerializablePlayer | undefined;
          let stolenJokerType: JokerType | undefined;
          if (jokerType === 'joker_heist') {
            const teamTargetId = params.action.targetPlayerId
              ? String(params.action.targetPlayerId)
              : undefined;
            const chosen =
              (teamTargetId ? enemyWithJokers.find((p) => p.id === teamTargetId) : undefined) ??
              enemyWithJokers[Math.floor(Math.random() * enemyWithJokers.length)];
            if (chosen && chosen.jokers && chosen.jokers.length > 0) {
              const stealIdx = Math.floor(Math.random() * chosen.jokers.length);
              const [stolen] = chosen.jokers.splice(stealIdx, 1);
              if (stolen) {
                player.jokers.push(stolen);
                stolenFrom = chosen;
                stolenJokerType = stolen.type;
              }
            }
          }
          const appliedImmediately = jokerType === 'time_pressure' && room.activeTeam === oppId && Boolean(room.turnEndsAt);
          const stolenPts =
            jokerType === 'point_steal'
              ? Math.min(POINT_STEAL_POINTS, oppTeam.score)
              : jokerType === 'robin_hood'
                ? Math.min(ROBIN_HOOD_POINTS, Math.max(0, oppTeam.score))
                : 0;
          const stolenMeters = stolenPts * 10;
          const targetName =
            jokerType === 'joker_heist'
              ? stolenFrom?.name
              : jokerType === 'double_turn' ||
                  jokerType === 'hot_potato' ||
                  jokerType === 'boomerang' ||
                  jokerType === 'time_pressure' ||
                  jokerType === 'point_steal' ||
                  jokerType === 'ink_cloud' ||
                  jokerType === 'robin_hood' ||
                  jokerType === 'earthquake'
                ? oppTeam.name
                : undefined;
          let outcomeText: string | undefined;
          let deltaMeters: number | undefined;
          let luckyRoll = 0;
          if (jokerType === 'lucky_dip') {
            luckyRoll = Math.floor(Math.random() * 3);
            if (luckyRoll === 0) {
              outcomeText = `Schatztruhe! +${LUCKY_DIP_TREASURE_POINTS * 10} m Tiefe!`;
              deltaMeters = LUCKY_DIP_TREASURE_POINTS * 10;
            } else if (luckyRoll === 1) {
              outcomeText = `Turbo-Strömung! +${Math.round(LUCKY_DIP_EXTRA_TIME_MS / 1000)} Sek.!`;
            } else {
              outcomeText = `Alter Stiefel! −${LUCKY_DIP_BOOT_PENALTY_POINTS * 10} m!`;
              deltaMeters = -LUCKY_DIP_BOOT_PENALTY_POINTS * 10;
            }
          }
          room.lastTurnEvent = {
            id: room.eventCounter++,
            type: 'joker_used',
            playerId: player.id,
            playerName: player.name,
            jokerType,
            targetPlayerId: stolenFrom?.id,
            targetPlayerName: targetName,
            stolenJokerType,
            stolenMeters: stolenMeters > 0 ? stolenMeters : undefined,
            deltaMeters,
            outcomeText,
            message: describeJokerUsage(player.name, jokerType, targetName, {
              stolenMeters,
              appliedImmediately,
              outcomeText,
            }),
          };
          if (jokerType === 'skip_pass' || jokerType === 'hot_potato' || jokerType === 'boomerang') {
            ownTeam.extraTurnsOwed = 0;
            room.typingPreview = undefined;
            advanceAfterTeamTurnSync(room, ownTeam.id, now);
          } else if (jokerType === 'extra_life') {
            ownTeam.lives = Math.min(MAX_PLAYER_LIVES, ownTeam.lives + 1);
            ownTeam.maxLives = Math.max(ownTeam.maxLives, ownTeam.lives);
          } else if (jokerType === 'double_points') {
            ownTeam.doublePointsActive = true;
          } else if (jokerType === 'double_turn') {
            oppTeam.extraTurnsOwed = 1;
          } else if (jokerType === 'ink_cloud') {
            oppTeam.inkedTurn = room.activeTeam === oppId ? room.turnNumber : -1;
          } else if (jokerType === 'extra_time' && room.turnEndsAt) {
            const nextRem = Math.min(MAX_TURN_REMAINING_MS, Math.max(0, room.turnEndsAt - now) + EXTRA_TIME_JOKER_MS);
            room.turnEndsAt = now + nextRem;
            room.turnDurationMs = Math.max(room.turnDurationMs ?? room.settings.turnDurationSec * 1000, nextRem);
          } else if (jokerType === 'time_pressure') {
            if (appliedImmediately && room.turnEndsAt) {
              room.turnEndsAt = now + Math.max(MIN_TURN_AFTER_PENALTY_MS, Math.max(0, room.turnEndsAt - now) - TIME_PRESSURE_PENALTY_MS);
            } else {
              oppTeam.timePenaltyMs = TIME_PRESSURE_PENALTY_MS;
            }
          } else if (jokerType === 'swap_prompt') {
            const pool = getPromptPool(room);
            if (!Array.isArray(room.promptIds) || room.promptIds.length === 0) room.promptIds = pool.map((p) => p.id);
            if (room.promptIds.length > 1) {
              const curIdx = (Math.max(1, room.currentRound) - 1) % room.promptIds.length;
              const [oldId] = room.promptIds.splice(curIdx, 1);
              if (oldId) room.promptIds.push(oldId);
            }
            room.turnsOnCurrentPrompt = 0;
            room.roundStage = 'NORMAL';
            room.usedWordsInRound = [];
            room.typingPreview = undefined;
            for (const p of Object.values(room.players)) p.myAcceptedInPrompt = [];
            startTeamTurnOnRoom(room, now, ownTeam.id);
          } else if (jokerType === 'point_steal' || jokerType === 'robin_hood') {
            oppTeam.score = Math.max(0, oppTeam.score - stolenPts);
            oppTeam.depthMeters = oppTeam.score * 10;
            ownTeam.score += stolenPts;
            ownTeam.depthMeters = ownTeam.score * 10;
            const targetDepth = room.settings.targetDepthMeters;
            if (targetDepth > 0 && ownTeam.depthMeters >= targetDepth) {
              room.winningTeam = ownTeam.id;
              room.winnerId = player.id;
              finishMatchSync(room, 'depth_reached');
            }
          } else if (jokerType === 'lucky_dip') {
            if (luckyRoll === 0) {
              ownTeam.score += LUCKY_DIP_TREASURE_POINTS;
              ownTeam.depthMeters = ownTeam.score * 10;
              const targetDepth = room.settings.targetDepthMeters;
              if (targetDepth > 0 && ownTeam.depthMeters >= targetDepth) {
                room.winningTeam = ownTeam.id;
                room.winnerId = player.id;
                finishMatchSync(room, 'depth_reached');
              }
            } else if (luckyRoll === 1 && room.turnEndsAt) {
              const nextRem = Math.min(MAX_TURN_REMAINING_MS, Math.max(0, room.turnEndsAt - now) + LUCKY_DIP_EXTRA_TIME_MS);
              room.turnEndsAt = now + nextRem;
              room.turnDurationMs = Math.max(room.turnDurationMs ?? room.settings.turnDurationSec * 1000, nextRem);
            } else if (luckyRoll === 2) {
              ownTeam.score = Math.max(0, ownTeam.score - LUCKY_DIP_BOOT_PENALTY_POINTS);
              ownTeam.depthMeters = ownTeam.score * 10;
            }
          } else if (jokerType === 'earthquake') {
            oppTeam.score = Math.max(0, oppTeam.score - EARTHQUAKE_POINTS);
            oppTeam.depthMeters = oppTeam.score * 10;
          } else if (jokerType === 'time_freeze' && room.turnEndsAt) {
            const nextRem = Math.min(
              MAX_TURN_REMAINING_MS,
              room.settings.turnDurationSec * 1000 + TIME_FREEZE_BONUS_MS
            );
            room.turnEndsAt = now + nextRem;
            room.turnDurationMs = Math.max(
              room.turnDurationMs ?? room.settings.turnDurationSec * 1000,
              nextRem
            );
          }
          mutated = true;
          break;
        }
        const isMyTurn = room.activePlayerId === player.id;
        let resolvedTarget: SerializablePlayer | undefined;

        if (jokerType === 'skip_pass' && !isMyTurn) {
          error = '„Weitergeben“ kannst du nur in deinem eigenen Zug einsetzen.';
          break;
        }
        if (jokerType === 'hot_potato' && !isMyTurn) {
          error = '„Heiße Kartoffel“ kannst du nur in deinem eigenen Zug einsetzen.';
          break;
        }
        if (jokerType === 'swap_prompt' && !isMyTurn) {
          error = '„Neue Frage“ kannst du nur in deinem eigenen Zug einsetzen.';
          break;
        }
        if (jokerType === 'swap_prompt' && getPromptPool(room).length <= 1) {
          error = 'Keine andere Frage zum Tauschen verfügbar.';
          break;
        }
        if (jokerType === 'extra_time' && (!isMyTurn || !room.turnEndsAt)) {
          error = '„+5 Sek.“ kannst du nur in deinem eigenen Zug einsetzen.';
          break;
        }
        if (jokerType === 'safe_round' && isPlayerSafeThisRound(room, player)) {
          error = 'Du bist für diese Frage schon sicher!';
          break;
        }
        if (jokerType === 'extra_life' && player.lives >= MAX_PLAYER_LIVES) {
          error = `Du hast bereits das Maximum von ${MAX_PLAYER_LIVES} Leben.`;
          break;
        }
        if (jokerType === 'double_points' && player.doublePointsActive) {
          error = '2× Tiefe ist für dein nächstes Wort schon aktiv!';
          break;
        }
        if (jokerType === 'boomerang' && !isMyTurn) {
          error = '„Bumerang“ kannst du nur in deinem eigenen Zug einsetzen.';
          break;
        }
        if (jokerType === 'lucky_dip' && !isMyTurn) {
          error = '„Wundertüte“ kannst du nur in deinem eigenen Zug einsetzen.';
          break;
        }
        if (jokerType === 'time_freeze' && (!isMyTurn || !room.turnEndsAt)) {
          error = '„Eiszeit“ kannst du nur in deinem eigenen Zug einsetzen.';
          break;
        }
        if (
          jokerType === 'earthquake' &&
          !getAlivePlayers(room).some((p) => p.id !== player.id && p.score > 0)
        ) {
          error = 'Niemand hat gerade Tiefe, die du erschüttern könntest.';
          break;
        }
        let boomerangTarget: SerializablePlayer | undefined;
        if (jokerType === 'boomerang') {
          const prev = room.previousActivePlayerId
            ? room.players[room.previousActivePlayerId]
            : undefined;
          if (!prev || prev.id === player.id || prev.eliminated || prev.isSpectator || isPlayerSafeThisRound(room, prev)) {
            error = 'Niemand zum Zurückwerfen verfügbar (vorherige Person ist nicht mehr im Zug).';
            break;
          }
          boomerangTarget = prev;
        }
        if (jokerType === 'reverse_order' && getEligiblePlayers(room).length < 3) {
          error = 'Richtungswechsel lohnt sich erst ab 3 aktiven Spielern.';
          break;
        }
        if (jokerType === 'chaos_shuffle' && getEligiblePlayers(room).length < 3) {
          error = 'Salatschleuder lohnt sich erst ab 3 aktiven Spielern.';
          break;
        }
        let robinLeader: SerializablePlayer | undefined;
        if (jokerType === 'robin_hood') {
          const others = getAlivePlayers(room).filter((p) => p.id !== player.id && p.score > 0);
          others.sort((a, b) => b.score - a.score);
          if (others.length === 0 || others[0].score <= player.score) {
            error = 'Du liegst schon ganz vorne – Robin Hood hat kein Ziel!';
            break;
          }
          robinLeader = others[0];
        }

        if (
          jokerType === 'double_turn' ||
          jokerType === 'hot_potato' ||
          jokerType === 'time_pressure' ||
          jokerType === 'point_steal' ||
          jokerType === 'ink_cloud' ||
          jokerType === 'joker_heist'
        ) {
          const targetId = params.action.targetPlayerId
            ? String(params.action.targetPlayerId)
            : undefined;
          const activeRemaining = room.turnEndsAt ? Math.max(0, room.turnEndsAt - now) : 0;
          const basePool =
            jokerType === 'point_steal' || jokerType === 'joker_heist'
              ? getAlivePlayers(room)
              : getEligiblePlayers(room);
          const isCandidateValid = (c: SerializablePlayer): string | null => {
            if (c.id === player.id || c.eliminated || c.isSpectator) {
              return 'Diese Person kann gerade nicht gewählt werden.';
            }
            if (
              jokerType !== 'point_steal' &&
              jokerType !== 'joker_heist' &&
              isPlayerSafeThisRound(room, c)
            ) {
              return `${c.name} ist diese Frage sicher.`;
            }
            if (jokerType === 'double_turn' && (c.extraTurnsOwed ?? 0) >= 1) {
              return `${c.name} ist schon im Doppelzug.`;
            }
            if (jokerType === 'time_pressure') {
              if (c.id === room.activePlayerId && activeRemaining <= MIN_TURN_AFTER_PENALTY_MS) {
                return `${c.name} hat kaum noch Zeit übrig.`;
              }
              if (c.id !== room.activePlayerId && (c.timePenaltyMs ?? 0) > 0) {
                return `${c.name} steht bereits unter Zeitdruck.`;
              }
            }
            if (jokerType === 'point_steal' && c.score <= 0) {
              return `${c.name} hat noch keine Tiefe zum Klauen.`;
            }
            if (jokerType === 'joker_heist' && (c.jokers?.length ?? 0) === 0) {
              return `${c.name} hat gerade keinen Joker.`;
            }
            if (jokerType === 'ink_cloud' && (c.inkedTurn === -1 || c.inkedTurn === room.turnNumber)) {
              return `${c.name} steckt bereits in einer Tintenwolke.`;
            }
            return null;
          };

          const eligibleOpponents = basePool.filter((c) => isCandidateValid(c) === null);
          if (targetId) {
            const candidate = room.players[targetId];
            if (!candidate) {
              error = 'Diese Person kann gerade nicht gewählt werden.';
              break;
            }
            const errMsg = isCandidateValid(candidate);
            if (errMsg) {
              error = errMsg;
              break;
            }
            resolvedTarget = candidate;
          } else if (eligibleOpponents.length === 1) {
            resolvedTarget = eligibleOpponents[0];
          } else if (eligibleOpponents.length === 0) {
            error = 'Kein passendes Ziel verfügbar.';
            break;
          } else {
            error = 'Bitte wähle eine Zielperson.';
            break;
          }
        }

        player.jokers.splice(idx, 1);
        player.jokersUsedCount = (player.jokersUsedCount ?? 0) + 1;

        let passReceiver: SerializablePlayer | undefined;
        if (jokerType === 'skip_pass') {
          const nextId =
            room.roundStage === 'FINAL_CHECK'
              ? (room.finalCheckPendingIds ?? []).find((id) => id !== player.id)
              : pickNextAliveId(room);
          if (nextId && nextId !== player.id) {
            passReceiver = room.players[nextId];
          }
        }

        const appliedImmediately =
          jokerType === 'time_pressure' &&
          Boolean(resolvedTarget && resolvedTarget.id === room.activePlayerId && room.turnEndsAt);
        const stolenPoints =
          jokerType === 'point_steal' && resolvedTarget
            ? Math.min(POINT_STEAL_POINTS, resolvedTarget.score)
            : jokerType === 'robin_hood' && robinLeader
              ? Math.min(ROBIN_HOOD_POINTS, robinLeader.score)
              : 0;
        const stolenMeters = stolenPoints * 10;

        let outcomeText: string | undefined;
        let deltaMeters: number | undefined;
        let luckyRoll = 0;
        if (jokerType === 'lucky_dip') {
          luckyRoll = Math.floor(Math.random() * 3);
          if (luckyRoll === 0) {
            outcomeText = `Schatztruhe! +${LUCKY_DIP_TREASURE_POINTS * 10} m Tiefe!`;
            deltaMeters = LUCKY_DIP_TREASURE_POINTS * 10;
          } else if (luckyRoll === 1) {
            outcomeText = `Turbo-Strömung! +${Math.round(LUCKY_DIP_EXTRA_TIME_MS / 1000)} Sek.!`;
          } else {
            outcomeText = `Alter Stiefel! −${LUCKY_DIP_BOOT_PENALTY_POINTS * 10} m!`;
            deltaMeters = -LUCKY_DIP_BOOT_PENALTY_POINTS * 10;
          }
        }

        let stolenJokerType: JokerType | undefined;
        if (jokerType === 'joker_heist' && resolvedTarget && resolvedTarget.jokers && resolvedTarget.jokers.length > 0) {
          const stealIdx = Math.floor(Math.random() * resolvedTarget.jokers.length);
          const [stolen] = resolvedTarget.jokers.splice(stealIdx, 1);
          if (stolen) {
            player.jokers.push(stolen);
            stolenJokerType = stolen.type;
          }
        }

        const eventTarget = resolvedTarget ?? boomerangTarget ?? robinLeader ?? passReceiver;
        const message = describeJokerUsage(player.name, jokerType, eventTarget?.name, {
          stolenMeters,
          appliedImmediately,
          outcomeText,
        });
        room.lastTurnEvent = {
          id: room.eventCounter++,
          type: 'joker_used',
          playerId: player.id,
          playerName: player.name,
          jokerType,
          targetPlayerId: eventTarget?.id,
          targetPlayerName: eventTarget?.name,
          stolenJokerType,
          stolenMeters: stolenMeters > 0 ? stolenMeters : undefined,
          deltaMeters,
          outcomeText,
          message,
        };

        switch (jokerType) {
          case 'skip_pass':
            room.typingPreview = undefined;
            player.extraTurnsOwed = 0;
            advanceAfterTurnCompletedSync(room, player.id, now, true);
            break;
          case 'hot_potato':
            room.typingPreview = undefined;
            player.extraTurnsOwed = 0;
            if (room.roundStage === 'FINAL_CHECK') {
              const rest = (room.finalCheckPendingIds ?? []).filter(
                (id) => id !== player.id && id !== resolvedTarget?.id
              );
              room.finalCheckPendingIds = resolvedTarget ? [resolvedTarget.id, ...rest] : rest;
            }
            startTurnOnRoom(room, now, resolvedTarget?.id);
            break;
          case 'safe_round':
            player.safeForPromptRound = room.currentRound;
            player.extraTurnsOwed = 0;
            room.finalCheckPendingIds = (room.finalCheckPendingIds ?? []).filter(
              (id) => id !== player.id
            );
            if (isMyTurn) {
              room.typingPreview = undefined;
              advanceAfterTurnCompletedSync(room, player.id, now, true);
            }
            break;
          case 'extra_life':
            player.lives = Math.min(MAX_PLAYER_LIVES, player.lives + 1);
            player.maxLives = Math.max(player.maxLives, player.lives);
            break;
          case 'double_turn':
            if (resolvedTarget) resolvedTarget.extraTurnsOwed = 1;
            break;
          case 'extra_time': {
            const currentRemaining = Math.max(0, (room.turnEndsAt ?? now) - now);
            const nextRemaining = Math.min(
              MAX_TURN_REMAINING_MS,
              currentRemaining + EXTRA_TIME_JOKER_MS
            );
            room.turnEndsAt = now + nextRemaining;
            room.turnDurationMs = Math.max(
              room.turnDurationMs ?? room.settings.turnDurationSec * 1000,
              nextRemaining
            );
            break;
          }
          case 'time_pressure': {
            if (resolvedTarget) {
              if (appliedImmediately && room.turnEndsAt) {
                const currentRemaining = Math.max(0, room.turnEndsAt - now);
                const nextRemaining = Math.max(
                  MIN_TURN_AFTER_PENALTY_MS,
                  currentRemaining - TIME_PRESSURE_PENALTY_MS
                );
                room.turnEndsAt = now + nextRemaining;
              } else {
                resolvedTarget.timePenaltyMs = TIME_PRESSURE_PENALTY_MS;
              }
            }
            break;
          }
          case 'double_points':
            player.doublePointsActive = true;
            break;
          case 'swap_prompt': {
            const pool = getPromptPool(room);
            if (!Array.isArray(room.promptIds) || room.promptIds.length === 0) {
              room.promptIds = pool.map((p) => p.id);
            }
            if (room.promptIds.length > 1) {
              const curIdx = (Math.max(1, room.currentRound) - 1) % room.promptIds.length;
              const [oldId] = room.promptIds.splice(curIdx, 1);
              if (oldId) room.promptIds.push(oldId);
            }
            room.turnsOnCurrentPrompt = 0;
            room.roundStage = 'NORMAL';
            room.finalCheckPendingIds = [];
            room.usedWordsInRound = [];
            room.typingPreview = undefined;
            for (const p of Object.values(room.players)) {
              p.myAcceptedInPrompt = [];
              if (p.safeForPromptRound === room.currentRound) {
                p.safeForPromptRound = undefined;
              }
            }
            startTurnOnRoom(room, now, player.id);
            break;
          }
          case 'reverse_order': {
            room.playerOrder.reverse();
            if (room.roundStage === 'FINAL_CHECK' && (room.finalCheckPendingIds ?? []).length > 2) {
              const [head, ...rest] = room.finalCheckPendingIds;
              room.finalCheckPendingIds = [head, ...rest.reverse()];
            }
            break;
          }
          case 'point_steal': {
            if (resolvedTarget && stolenPoints > 0) {
              resolvedTarget.score = Math.max(0, resolvedTarget.score - stolenPoints);
              resolvedTarget.depthMeters = resolvedTarget.score * 10;
              player.score += stolenPoints;
              player.depthMeters = player.score * 10;
            }
            const targetDepth = room.settings.targetDepthMeters;
            if (targetDepth > 0 && player.depthMeters >= targetDepth) {
              room.winnerId = player.id;
              finishMatchSync(room, 'depth_reached');
            }
            break;
          }
          case 'boomerang': {
            room.typingPreview = undefined;
            player.extraTurnsOwed = 0;
            if (room.roundStage === 'FINAL_CHECK' && boomerangTarget) {
              const rest = (room.finalCheckPendingIds ?? []).filter(
                (id) => id !== player.id && id !== boomerangTarget.id
              );
              room.finalCheckPendingIds = [boomerangTarget.id, ...rest];
            }
            startTurnOnRoom(room, now, boomerangTarget?.id);
            break;
          }
          case 'ink_cloud': {
            if (resolvedTarget) {
              resolvedTarget.inkedTurn =
                resolvedTarget.id === room.activePlayerId ? room.turnNumber : -1;
            }
            break;
          }
          case 'chaos_shuffle': {
            shuffleArrayInPlace(room.playerOrder);
            if (room.roundStage === 'FINAL_CHECK' && (room.finalCheckPendingIds ?? []).length > 2) {
              const [head, ...rest] = room.finalCheckPendingIds;
              room.finalCheckPendingIds = [head, ...shuffleArrayInPlace(rest)];
            }
            break;
          }
          case 'robin_hood': {
            if (robinLeader && stolenPoints > 0) {
              robinLeader.score = Math.max(0, robinLeader.score - stolenPoints);
              robinLeader.depthMeters = robinLeader.score * 10;
              const aliveOthers = getAlivePlayers(room)
                .filter((p) => p.id !== robinLeader.id && p.id !== player.id)
                .sort((a, b) => a.score - b.score);
              const trailing = aliveOthers[0];
              if (trailing) {
                const half = Math.floor(stolenPoints / 2);
                const actorShare = stolenPoints - half;
                player.score += actorShare;
                player.depthMeters = player.score * 10;
                trailing.score += half;
                trailing.depthMeters = trailing.score * 10;
              } else {
                player.score += stolenPoints;
                player.depthMeters = player.score * 10;
              }
              const targetDepth = room.settings.targetDepthMeters;
              if (targetDepth > 0 && player.depthMeters >= targetDepth) {
                room.winnerId = player.id;
                finishMatchSync(room, 'depth_reached');
              }
            }
            break;
          }
          case 'lucky_dip': {
            if (luckyRoll === 0) {
              player.score += LUCKY_DIP_TREASURE_POINTS;
              player.depthMeters = player.score * 10;
              const targetDepth = room.settings.targetDepthMeters;
              if (targetDepth > 0 && player.depthMeters >= targetDepth) {
                room.winnerId = player.id;
                finishMatchSync(room, 'depth_reached');
              }
            } else if (luckyRoll === 1 && room.turnEndsAt) {
              const nextRem = Math.min(
                MAX_TURN_REMAINING_MS,
                Math.max(0, room.turnEndsAt - now) + LUCKY_DIP_EXTRA_TIME_MS
              );
              room.turnEndsAt = now + nextRem;
              room.turnDurationMs = Math.max(
                room.turnDurationMs ?? room.settings.turnDurationSec * 1000,
                nextRem
              );
            } else if (luckyRoll === 2) {
              player.score = Math.max(0, player.score - LUCKY_DIP_BOOT_PENALTY_POINTS);
              player.depthMeters = player.score * 10;
            }
            break;
          }
          case 'joker_heist':
            break;
          case 'earthquake': {
            for (const p of getAlivePlayers(room)) {
              if (p.id === player.id) continue;
              p.score = Math.max(0, p.score - EARTHQUAKE_POINTS);
              p.depthMeters = p.score * 10;
            }
            break;
          }
          case 'time_freeze': {
            if (room.turnEndsAt) {
              const nextRem = Math.min(
                MAX_TURN_REMAINING_MS,
                room.settings.turnDurationSec * 1000 + TIME_FREEZE_BONUS_MS
              );
              room.turnEndsAt = now + nextRem;
              room.turnDurationMs = Math.max(
                room.turnDurationMs ?? room.settings.turnDurationSec * 1000,
                nextRem
              );
            }
            break;
          }
        }

        mutated = true;
        break;
      }
    }

    if (shouldDelete) {
      await deleteRoomStateJson(code);
      return { left: true };
    }

    if (!mutated && !timerChanged) {
      return type === 'typing_preview' ? {} : { room, wordFeedback, error };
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
      if (pendingWordStat && pendingWordStat.result.accepted) {
        const statPromise = recordWordAttemptStatAsync(
          pendingWordStat.playerId,
          pendingWordStat.playerName,
          true,
          pendingWordStat.result.normalizedWord,
          pendingWordStat.result.points,
          pendingWordStat.result.rarityTier === 'krillion'
        ).catch(() => {});
        if (process.env.VERCEL) {
          await Promise.race([
            statPromise,
            new Promise<void>((resolve) => setTimeout(resolve, 250)),
          ]);
        } else {
          void statPromise;
        }
      }
      if (prevPhase !== 'GAME_OVER' && room.phase === 'GAME_OVER' && room.turnNumber > 0) {
        await recordMatchIfFinished(room);
      }
      if (left) {
        return { left: true };
      }
      if (type === 'typing_preview' && !timerChanged) {
        return {};
      }
      return { room, wordFeedback, error };
    }
    await sleepJitter();
  }

  if (type === 'typing_preview') {
    return {};
  }

  if (type === 'sync_state') {
    const latest = await loadRoomStateWithVersion(code);
    if (!latest) return { expired: true, error: 'Raum existiert nicht mehr.' };
    const room = normalizeLoadedRoom(JSON.parse(latest.json) as SerializableRoom, latest.version);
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
    avatar: p.avatar,
    accountId: p.accountId,
    customAvatarUrl: safeCustomAvatarUrl(p.customAvatarUrl),
    equippedPet: p.equippedPet,
    avatarAnimation: p.avatarAnimation,
    avatarFrame: p.avatarFrame,
    equippedTitle: p.equippedTitle,
    level: p.level,
    team: p.team,
    isHost: p.isHost,
    connected: p.connected,
    isReady: p.isReady,
    lives: p.lives,
    maxLives: p.maxLives,
    eliminated: p.eliminated,
    score: p.score,
    depthMeters: p.depthMeters,
    streak: p.streak ?? 0,
    bestStreak: p.bestStreak ?? 0,
    jokersUsedCount: p.jokersUsedCount ?? 0,
    closestSaveMs: p.closestSaveMs,
    roundStatus: p.roundStatus,
    acceptedCountThisRound: p.myAcceptedInPrompt.length,
    wrongAttemptsThisRound: p.wrongAttemptsThisRound,
    correctWordsTotal: p.correctWordsTotal,
    krillionCount: p.krillionCount,
    lastWord: p.lastWord,
    bestSingleWord: p.bestSingleWord,
    jokerCount: Array.isArray(p.jokers) ? p.jokers.length : 0,
    isSafeThisRound: isPlayerSafeThisRound(room, p),
    extraTurnsOwed: Number(p.extraTurnsOwed ?? 0),
    doublePointsActive: Boolean(p.doublePointsActive),
    timePenaltyMs: Number(p.timePenaltyMs ?? 0),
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

  const sortedWinner = sortPlayersForRanking(
    publicPlayers.map((p) => ({
      ...p,
      isSpectator: Boolean(room.players[p.id]?.isSpectator),
    })),
    room.winnerId
  );

  const me = room.players[myPlayerId];
  const typingValid =
    room.phase === 'PLAYING' &&
    room.typingPreview &&
    room.typingPreview.turnNumber === room.turnNumber &&
    (room.settings.teamMode
      ? Boolean(room.activeTeam && room.players[room.typingPreview.playerId]?.team === room.activeTeam)
      : room.typingPreview.playerId === room.activePlayerId);

  const isInkBlinded =
    room.phase === 'PLAYING' &&
    (room.settings.teamMode
      ? Boolean(
          me?.team &&
            room.activeTeam === me.team &&
            room.teams?.[me.team]?.inkedTurn === room.turnNumber
        )
      : Boolean(me && room.activePlayerId === me.id && me.inkedTurn === room.turnNumber));
  const recentWords = room.usedWordsInRound.slice(-40);
  const visibleWords = isInkBlinded
    ? recentWords.map((entry) => ({ ...entry, word: '••••' }))
    : recentWords;

  return {
    code: room.code,
    phase: room.phase,
    roundStage: room.roundStage ?? 'NORMAL',
    finalCheckPendingIds: room.finalCheckPendingIds ?? [],
    settings: mergeRoomSettings(DEFAULT_ROOM_SETTINGS, room.settings ?? {}),
    players: publicPlayers,
    myPlayerId,
    activePlayerId: room.activePlayerId,
    teams: room.teams,
    activeTeam: room.settings.teamMode ? (room.activeTeam ?? null) : null,
    teamTimeoutEndsAt: room.teamTimeoutEndsAt,
    teamTimeoutByTeam: room.teamTimeoutByTeam,
    winningTeam: room.phase === 'GAME_OVER' ? room.winningTeam : undefined,
    turnNumber: room.turnNumber,
    turnsOnCurrentPrompt: room.turnsOnCurrentPrompt,
    currentRound: room.currentRound,
    countdownEndsAt: room.countdownEndsAt,
    roundEndsAt: room.turnEndsAt,
    turnEndsAt: room.turnEndsAt,
    turnDurationMs: room.turnDurationMs ?? room.settings.turnDurationSec * 1000,
    pausedRemainingMs: room.pausedRemainingMs,
    currentPrompt,
    usedWordsInRound: visibleWords,
    inkBlinded: isInkBlinded || undefined,
    lastTurnEvent: room.lastTurnEvent,
    typingPreview: typingValid ? room.typingPreview : undefined,
    myAcceptedAnswers: me?.myAcceptedInPrompt ?? [],
    myJokers: Array.isArray(me?.jokers) ? me.jokers : [],
    gameWinner:
      room.phase === 'GAME_OVER' && sortedWinner.length > 0
        ? publicPlayers.find((p) => p.id === sortedWinner[0].id)
        : undefined,
    winReason: room.phase === 'GAME_OVER' ? room.winReason : undefined,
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

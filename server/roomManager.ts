import { customAlphabet } from 'nanoid';
import type { WebSocket } from 'ws';
import type {
  AvatarAnimationId,
  AvatarFrameId,
  AvatarId,
  ClientToServerMessage,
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
  ServerToClientMessage,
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
  StorageUnavailableError,
  deleteRoomStateJson,
  listStoredRoomCodes,
  loadRoomStateJson,
  loadRoomStateWithVersion,
  recordMatchCompletionAsync,
  recordWordAttemptStatAsync,
  saveRoomStateJson,
} from './storage.ts';
import {
  getCategoryLabel,
  getPromptById,
  selectPromptsForMatch,
  validateWordForPrompt,
  type PromptDefinition,
} from './promptBank.ts';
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

const generateRoomCode = customAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 6);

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

interface InternalPlayer {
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
  jokers: PlayerJoker[];
  safeForPromptRound?: number;
  extraTurnsOwed: number;
  doublePointsActive: boolean;
  timePenaltyMs?: number;
  inkedTurn?: number;
  lastSubmitAt: number;
  disconnectTimer?: NodeJS.Timeout;
  ws?: WebSocket;
}

interface InternalRoom {
  code: string;
  version: number;
  phase: RoomPhase;
  roundStage: RoundStage;
  finalCheckPendingIds: string[];
  settings: RoomSettings;
  players: Map<string, InternalPlayer>;
  playerOrder: string[];
  prompts: PromptDefinition[];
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
  usedWordsLowerSet: Set<string>;
  lastTurnEvent?: TurnEventNotice;
  typingPreview?: TypingPreviewState;
  winnerId?: string;
  winReason?: MatchWinReason;
  eventCounter: number;
  countdownEndsAt?: number;
  turnEndsAt?: number;
  turnDurationMs?: number;
  pausedRemainingMs?: number;
  pendingValidationTurn?: number;
  pendingValidationUntil?: number;
  turnTimer?: NodeJS.Timeout;
  countdownTimer?: NodeJS.Timeout;
  teamTimeoutTimer?: NodeJS.Timeout;
  cleanupTimer?: NodeJS.Timeout;
  updatedAt: number;
}

interface PersistedRoomSnapshot {
  code: string;
  version?: number;
  phase: RoomPhase;
  roundStage: RoundStage;
  finalCheckPendingIds: string[];
  settings: RoomSettings;
  players: Array<Omit<InternalPlayer, 'ws' | 'disconnectTimer'>>;
  playerOrder: string[];
  promptIds: string[];
  customPromptList: PromptDefinition[];
  currentRound: number;
  activePlayerId: string | null;
  teams?: Record<TeamId, TeamState>;
  activeTeam?: TeamId | null;
  teamTimeoutEndsAt?: number;
  teamTimeoutByTeam?: TeamId;
  winningTeam?: TeamId;
  turnNumber: number;
  turnsOnCurrentPrompt: number;
  usedWordsInRound: TurnWordEntry[];
  lastTurnEvent?: TurnEventNotice;
  winnerId?: string;
  winReason?: MatchWinReason;
  eventCounter: number;
  countdownEndsAt?: number;
  turnEndsAt?: number;
  turnDurationMs?: number;
  pausedRemainingMs?: number;
  updatedAt: number;
}

export class RoomManager {
  private rooms: Map<string, InternalRoom> = new Map();
  private socketToPlayer: Map<WebSocket, { roomCode: string; playerId: string }> = new Map();
  private watchdogTimer: NodeJS.Timeout;
  private idleSweepTimer: NodeJS.Timeout;

  constructor() {
    this.watchdogTimer = setInterval(() => {
      this.tickWatchdog();
    }, 350);
    this.watchdogTimer.unref?.();

    this.idleSweepTimer = setInterval(() => {
      this.sweepExpiredRooms();
    }, 5 * 60_000);
    this.idleSweepTimer.unref?.();
  }

  public async warmupFromStorage(): Promise<void> {
    try {
      const codes = await listStoredRoomCodes();
      for (const code of codes) {
        await this.ensureRoomLoaded(code);
      }
    } catch {}
  }

  private sweepExpiredRooms(): void {
    const maxIdleMs = 6 * 60 * 60 * 1000; // 6 hours
    const now = Date.now();
    for (const [code, room] of this.rooms.entries()) {
      const hasConnected = Array.from(room.players.values()).some((p) => p.connected);
      if (!hasConnected && now - room.updatedAt > maxIdleMs) {
        this.clearTimers(room);
        if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
        this.rooms.delete(code);
        void deleteRoomStateJson(code).catch(() => {});
      }
    }
  }

  public dispose(): void {
    clearInterval(this.watchdogTimer);
    clearInterval(this.idleSweepTimer);
    for (const room of this.rooms.values()) {
      this.clearTimers(room);
      if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
      for (const p of room.players.values()) {
        if (p.disconnectTimer) clearTimeout(p.disconnectTimer);
      }
    }
  }

  private tickWatchdog(): void {
    for (const room of this.rooms.values()) {
      this.advanceRoomClock(room);
    }
  }

  private advanceRoomClock(room: InternalRoom): boolean {
    const now = Date.now();
    if (room.phase === 'PAUSED' && room.teamTimeoutEndsAt && now >= room.teamTimeoutEndsAt) {
      this.resumeMatch(room);
      return true;
    }
    if (room.phase === 'COUNTDOWN' && room.countdownEndsAt && now >= room.countdownEndsAt) {
      if (room.countdownTimer) {
        clearTimeout(room.countdownTimer);
        room.countdownTimer = undefined;
      }
      room.phase = 'PLAYING';
      room.countdownEndsAt = undefined;
      this.startTurn(room);
      return true;
    }

    if (room.phase === 'PLAYING' && room.turnEndsAt && now >= room.turnEndsAt + 60) {
      if (
        room.pendingValidationTurn === room.turnNumber &&
        room.pendingValidationUntil &&
        now < room.pendingValidationUntil
      ) {
        return false;
      }
      if (room.turnTimer) {
        clearTimeout(room.turnTimer);
        room.turnTimer = undefined;
      }
      this.handleTurnTimeout(room);
      return true;
    }

    return false;
  }

  private persistRoomSnapshot(room: InternalRoom): void {
    room.version = (room.version || 0) + 1;
    room.updatedAt = Date.now();
    const snapshot: PersistedRoomSnapshot = {
      code: room.code,
      version: room.version,
      phase: room.phase,
      roundStage: room.roundStage,
      finalCheckPendingIds: [...room.finalCheckPendingIds],
      settings: room.settings,
      players: Array.from(room.players.values()).map((p) => ({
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
        isSpectator: p.isSpectator,
        score: p.score,
        depthMeters: p.depthMeters,
        streak: p.streak,
        bestStreak: p.bestStreak ?? 0,
        jokersUsedCount: p.jokersUsedCount ?? 0,
        closestSaveMs: p.closestSaveMs,
        roundStatus: p.roundStatus,
        wrongAttemptsThisRound: p.wrongAttemptsThisRound,
        correctWordsTotal: p.correctWordsTotal,
        krillionCount: p.krillionCount,
        lastWord: p.lastWord,
        bestSingleWord: p.bestSingleWord,
        myAcceptedInPrompt: p.myAcceptedInPrompt,
        jokers: p.jokers,
        safeForPromptRound: p.safeForPromptRound,
        extraTurnsOwed: p.extraTurnsOwed,
        doublePointsActive: p.doublePointsActive,
        timePenaltyMs: p.timePenaltyMs ?? 0,
        lastSubmitAt: p.lastSubmitAt,
      })),
      playerOrder: [...room.playerOrder],
      promptIds: room.prompts.map((p) => p.id),
      customPromptList: room.prompts.filter((p) => p.category === 'eigene'),
      currentRound: room.currentRound,
      activePlayerId: room.activePlayerId,
      teams: room.teams,
      activeTeam: room.activeTeam,
      teamTimeoutEndsAt: room.teamTimeoutEndsAt,
      teamTimeoutByTeam: room.teamTimeoutByTeam,
      winningTeam: room.winningTeam,
      turnNumber: room.turnNumber,
      turnsOnCurrentPrompt: room.turnsOnCurrentPrompt,
      usedWordsInRound: [...room.usedWordsInRound],
      lastTurnEvent: room.lastTurnEvent,
      winnerId: room.winnerId,
      winReason: room.winReason,
      eventCounter: room.eventCounter,
      countdownEndsAt: room.countdownEndsAt,
      turnEndsAt: room.turnEndsAt,
      turnDurationMs: room.turnDurationMs,
      pausedRemainingMs: room.pausedRemainingMs,
      updatedAt: room.updatedAt,
    };
    void saveRoomStateJson(room.code, JSON.stringify(snapshot), room.version).catch(() => {});
  }

  private async ensureRoomLoaded(rawCode: string): Promise<InternalRoom | undefined> {
    const code = rawCode.trim().toUpperCase();
    if (!code) return undefined;
    const mem = this.rooms.get(code);
    if (mem) return mem;

    const loaded = await loadRoomStateWithVersion(code);
    if (!loaded) return undefined;

    try {
      const parsed = JSON.parse(loaded.json) as Partial<PersistedRoomSnapshot>;
      if (!parsed || !parsed.code || !parsed.players || !Array.isArray(parsed.players)) {
        return undefined;
      }

      const customMap = new Map<string, PromptDefinition>(
        (parsed.customPromptList ?? []).map((p) => [p.id, p])
      );
      const prompts: PromptDefinition[] = [];
      for (const pid of parsed.promptIds ?? []) {
        const builtIn = getPromptById(pid) ?? customMap.get(pid);
        if (builtIn) prompts.push(builtIn);
      }

      const playersMap = new Map<string, InternalPlayer>();
      for (const p of parsed.players) {
        playersMap.set(p.id, {
          ...p,
          customAvatarUrl: safeCustomAvatarUrl(p.customAvatarUrl),
          level:
            typeof p.level === 'number' && Number.isFinite(p.level) && p.level >= 1
              ? Math.floor(p.level)
              : undefined,
          team: isValidTeamId(p.team) ? p.team : undefined,
          bestStreak: Number(p.bestStreak ?? 0),
          jokersUsedCount: Number(p.jokersUsedCount ?? 0),
          closestSaveMs: typeof p.closestSaveMs === 'number' ? p.closestSaveMs : undefined,
          isReady: p.isHost ? true : Boolean(p.isReady),
          jokers: Array.isArray(p.jokers) ? p.jokers : [],
          safeForPromptRound: p.safeForPromptRound,
          extraTurnsOwed: Number(p.extraTurnsOwed ?? 0),
          doublePointsActive: Boolean(p.doublePointsActive),
          timePenaltyMs: Math.max(0, Number(p.timePenaltyMs ?? 0)),
          connected: false,
        });
      }

      const mergedSettings = this.mergeSettings(DEFAULT_ROOM_SETTINGS, parsed.settings ?? {});
      const phase = parsed.phase ?? 'LOBBY';
      const room: InternalRoom = {
        code: parsed.code,
        version: Math.max(1, Number(parsed.version ?? loaded.version ?? 1)),
        phase,
        roundStage: parsed.roundStage ?? 'NORMAL',
        finalCheckPendingIds: parsed.finalCheckPendingIds ?? [],
        settings: mergedSettings,
        players: playersMap,
        playerOrder: parsed.playerOrder ?? Array.from(playersMap.keys()),
        prompts:
          prompts.length > 0
            ? prompts
            : phase !== 'LOBBY'
              ? selectPromptsForMatch({
                  ...mergedSettings,
                  totalRounds: Math.max(mergedSettings.totalRounds, 50),
                })
              : [],
        currentRound: parsed.currentRound ?? 0,
        activePlayerId: parsed.activePlayerId ?? null,
        teams: parsed.teams,
        activeTeam: parsed.activeTeam ?? null,
        teamTimeoutEndsAt: parsed.teamTimeoutEndsAt,
        teamTimeoutByTeam: parsed.teamTimeoutByTeam,
        winningTeam: parsed.winningTeam,
        turnNumber: parsed.turnNumber ?? 0,
        turnsOnCurrentPrompt: parsed.turnsOnCurrentPrompt ?? 0,
        usedWordsInRound: parsed.usedWordsInRound ?? [],
        usedWordsLowerSet: new Set(
          (parsed.usedWordsInRound ?? []).map((w) => w.word.toLowerCase())
        ),
        lastTurnEvent: parsed.lastTurnEvent,
        winnerId: parsed.winnerId,
        winReason: parsed.winReason,
        eventCounter: parsed.eventCounter ?? 1,
        countdownEndsAt: parsed.countdownEndsAt,
        turnEndsAt: parsed.turnEndsAt,
        turnDurationMs: parsed.turnDurationMs,
        pausedRemainingMs: parsed.pausedRemainingMs,
        updatedAt: parsed.updatedAt ?? Date.now(),
      };
      if (room.settings.teamMode && room.phase === 'LOBBY') {
        autoBalanceUnassignedTeams(room.players.values());
      }

      this.rooms.set(code, room);

      // Re-arm active timers if restored mid-countdown, mid-turn, or mid-team-timeout
      const now = Date.now();
      if (room.phase === 'COUNTDOWN' && room.countdownEndsAt) {
        const delay = Math.max(0, room.countdownEndsAt - now);
        room.countdownTimer = setTimeout(() => {
          if (room.phase !== 'COUNTDOWN') return;
          room.phase = 'PLAYING';
          room.countdownEndsAt = undefined;
          this.startTurn(room);
        }, delay);
      } else if (room.phase === 'PLAYING' && room.turnEndsAt) {
        const delay = Math.max(0, room.turnEndsAt - now);
        room.turnTimer = setTimeout(() => {
          this.handleTurnTimeout(room);
        }, delay);
      } else if (room.phase === 'PAUSED' && room.teamTimeoutEndsAt) {
        const delay = Math.max(0, room.teamTimeoutEndsAt - now);
        room.teamTimeoutTimer = setTimeout(() => {
          this.resumeMatch(room);
        }, delay);
      }

      this.advanceRoomClock(room);
      return room;
    } catch {
      return undefined;
    }
  }

  public getPublicRooms(): PublicRoomListing[] {
    const list: PublicRoomListing[] = [];
    for (const room of this.rooms.values()) {
      if (!room.settings.isPublic) continue;
      if (room.players.size === 0) continue;
      const host = Array.from(room.players.values()).find((p) => p.isHost);
      list.push({
        code: room.code,
        hostName: host?.name ?? 'Gastgeber',
        playerCount: room.players.size,
        maxPlayers: room.settings.maxPlayers,
        phase: room.phase,
        difficulty: room.settings.difficulty,
        roundDurationSec: room.settings.turnDurationSec,
        totalRounds: room.settings.totalRounds,
      });
    }
    return list;
  }

  public handleConnection(ws: WebSocket): void {
    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as ClientToServerMessage;
        await this.handleMessage(ws, msg);
      } catch {
        this.send(ws, { type: 'error', message: 'Ungültige Nachricht.' });
      }
    });

    ws.on('error', () => {
      this.handleDisconnect(ws);
    });

    ws.on('close', () => {
      this.handleDisconnect(ws);
    });
  }

  private async handleMessage(ws: WebSocket, msg: ClientToServerMessage): Promise<void> {
    if (msg.type === 'ping') {
      this.send(ws, { type: 'pong', ts: msg.ts, serverTime: Date.now() });
      return;
    }

    if (msg.type === 'create_room') {
      try {
        await this.createRoom(ws, msg.playerName, msg.playerToken, msg.settings, {
          color: msg.color,
          avatar: msg.avatar,
          authToken: msg.authToken,
        });
      } catch (err) {
        this.send(ws, {
          type: 'error',
          message:
            err instanceof StorageUnavailableError
              ? 'Kurzer Speicherfehler – bitte nochmal versuchen.'
              : 'Raum konnte nicht erstellt werden.',
        });
      }
      return;
    }

    if (msg.type === 'join_room') {
      await this.joinRoom(ws, msg.roomCode, msg.playerName, msg.playerToken, {
        color: msg.color,
        avatar: msg.avatar,
        authToken: msg.authToken,
      });
      return;
    }

    const session = this.socketToPlayer.get(ws);
    if (!session) {
      this.send(ws, { type: 'error', message: 'Du bist in keinem Spielraum.' });
      return;
    }

    let room: InternalRoom | undefined;
    try {
      room = await this.ensureRoomLoaded(session.roomCode);
    } catch (err) {
      if (err instanceof StorageUnavailableError) {
        this.send(ws, {
          type: 'error',
          message: 'Kurzer Speicherfehler – bitte nochmal versuchen.',
        });
        return;
      }
      throw err;
    }
    if (!room) {
      this.socketToPlayer.delete(ws);
      this.send(ws, {
        type: 'room_expired',
        code: session.roomCode,
        reason: 'Dieser Spielraum ist nicht mehr aktiv.',
      });
      return;
    }

    const player = room.players.get(session.playerId);
    if (!player) {
      this.socketToPlayer.delete(ws);
      this.send(ws, {
        type: 'room_expired',
        code: session.roomCode,
        reason: 'Du bist nicht mehr in diesem Spielraum.',
      });
      return;
    }

    if (msg.type === 'sync_state') {
      this.advanceRoomClock(room);
      this.send(ws, {
        type: 'room_state',
        state: this.buildRoomStateForPlayer(room, player.id),
      });
      return;
    }

    switch (msg.type) {
      case 'leave_room':
        this.removePlayerFromRoom(room, player.id, true);
        break;

      case 'update_name': {
        const cleanName = this.sanitizeName(msg.name);
        if (cleanName) {
          player.name = cleanName;
          this.broadcastRoomState(room);
        }
        break;
      }

      case 'update_profile': {
        const verified = msg.authToken ? await resolveVerifiedAccountProfile(msg.authToken) : null;
        if (this.applyProfileUpdate(player, msg.name, msg.color, msg.avatar, verified)) {
          this.broadcastRoomState(room);
        }
        break;
      }

      case 'toggle_ready':
        if (room.phase === 'LOBBY' && !player.isHost) {
          player.isReady = !player.isReady;
          this.broadcastRoomState(room);
        }
        break;

      case 'set_team': {
        const err = this.handleSetTeam(room, player, msg.team, msg.targetPlayerId);
        if (err) this.send(ws, { type: 'error', message: err });
        break;
      }

      case 'team_timeout': {
        const err = this.handleTeamTimeout(room, player);
        if (err) this.send(ws, { type: 'error', message: err });
        break;
      }

      case 'update_settings':
        if (!player.isHost) {
          this.send(ws, { type: 'error', message: 'Nur der Host darf Einstellungen ändern.' });
          return;
        }
        if (room.phase !== 'LOBBY') {
          this.send(ws, { type: 'error', message: 'Einstellungen nur in der Lobby änderbar.' });
          return;
        }
        room.settings = this.mergeSettings(room.settings, msg.settings);
        if (room.settings.teamMode) {
          autoBalanceUnassignedTeams(room.players.values());
        }
        this.broadcastRoomState(room);
        break;

      case 'start_game': {
        if (!player.isHost) {
          this.send(ws, { type: 'error', message: 'Nur der Host kann starten.' });
          return;
        }
        const startErr = this.startMatch(room);
        if (startErr) {
          this.send(ws, { type: 'error', message: startErr });
        }
        break;
      }

      case 'pause_game':
        if (!player.isHost) return;
        this.pauseMatch(room);
        break;

      case 'resume_game': {
        const canResumeTimeout = Boolean(
          room.teamTimeoutByTeam && player.team === room.teamTimeoutByTeam
        );
        if (!player.isHost && !canResumeTimeout) return;
        this.resumeMatch(room);
        break;
      }

      case 'end_round_early':
        if (!player.isHost) return;
        if (room.phase === 'PLAYING' || room.phase === 'PAUSED') {
          if (!this.advancePrompt(room)) {
            this.finishMatch(room, 'rounds_finished');
          } else {
            this.startTurn(room);
          }
        }
        break;

      case 'end_game':
        if (!player.isHost) return;
        this.finishMatch(room, 'ended_by_host');
        break;

      case 'restart_lobby':
        if (!player.isHost) return;
        this.resetToLobby(room);
        break;

      case 'kick_player':
        if (!player.isHost || msg.targetPlayerId === player.id) return;
        this.kickPlayer(room, msg.targetPlayerId);
        break;

      case 'submit_word':
        await this.handleWordSubmission(room, player, msg.word);
        break;

      case 'typing_preview':
        this.handleTypingPreview(room, player, msg.text);
        break;

      case 'use_joker': {
        const err = this.handleUseJoker(room, player, msg.jokerId, msg.targetPlayerId);
        if (err) {
          this.send(ws, { type: 'error', message: err });
        }
        break;
      }
    }
  }

  // ==================== UNIFIED HTTP API METHODS ====================

  public async createRoomHttp(
    rawName: string,
    playerToken: string,
    partialSettings?: Partial<RoomSettings>,
    profile?: { color?: unknown; avatar?: unknown; authToken?: unknown }
  ): Promise<RoomStatePayload> {
    const { room, playerId } = await this.createRoomInternal(
      undefined,
      rawName,
      playerToken,
      partialSettings,
      profile
    );
    return this.buildRoomStateForPlayer(room, playerId);
  }

  public async joinRoomHttp(
    rawCode: string,
    rawName: string,
    playerToken: string,
    profile?: { color?: unknown; avatar?: unknown; authToken?: unknown }
  ): Promise<{ state?: RoomStatePayload; error?: string }> {
    const code = rawCode.trim().toUpperCase();
    const room = await this.ensureRoomLoaded(code);
    if (!room) {
      return { error: `Raum „${code}“ nicht gefunden.` };
    }
    const verified = profile?.authToken
      ? await resolveVerifiedAccountProfile(profile.authToken)
      : null;
    const existing = room.players.get(playerToken);
    if (existing) {
      if (existing.disconnectTimer) {
        clearTimeout(existing.disconnectTimer);
        existing.disconnectTimer = undefined;
      }
      existing.connected = true;
      const cleanName = this.sanitizeName(rawName);
      if (cleanName) existing.name = cleanName;
      const validColor = pickValidColor(profile?.color) ?? verified?.color;
      if (validColor) existing.color = validColor;
      const validAvatar = pickValidAvatar(profile?.avatar, verified) ?? verified?.avatar;
      if (validAvatar) existing.avatar = validAvatar;
      if (verified) applyVerifiedCosmetics(existing, verified);
      this.advanceRoomClock(room);
      this.broadcastRoomState(room);
      return { state: this.buildRoomStateForPlayer(room, existing.id) };
    }

    if (room.players.size >= room.settings.maxPlayers) {
      return { error: 'Raum ist voll.' };
    }

    const player = this.addNewPlayerToRoom(room, rawName, playerToken, undefined, profile, verified);
    this.broadcastEvent(room, `${player.name} ist beigetreten.`, 'info');
    this.broadcastRoomState(room);
    return { state: this.buildRoomStateForPlayer(room, player.id) };
  }

  public async getRoomStateHttp(
    rawCode: string,
    playerId: string
  ): Promise<{
    state?: RoomStatePayload;
    kicked?: boolean;
    expired?: boolean;
    reason?: string;
  }> {
    const code = rawCode.trim().toUpperCase();
    const room = await this.ensureRoomLoaded(code);
    if (!room) {
      return { expired: true, reason: 'Raum existiert nicht mehr.' };
    }
    this.advanceRoomClock(room);
    const player = room.players.get(playerId);
    if (!player) {
      return { kicked: true, reason: 'Du bist nicht mehr im Raum.' };
    }
    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
      player.disconnectTimer = undefined;
    }
    player.connected = true;
    return { state: this.buildRoomStateForPlayer(room, playerId) };
  }

  public async handleActionHttp(params: {
    roomCode: string;
    playerToken: string;
    action: Record<string, unknown>;
  }): Promise<{
    state?: RoomStatePayload;
    wordFeedback?: WordValidationResult;
    error?: string;
    left?: boolean;
    expired?: boolean;
    kicked?: boolean;
  }> {
    const code = params.roomCode.trim().toUpperCase();
    const room = await this.ensureRoomLoaded(code);
    if (!room) {
      return { expired: true, error: 'Dieser Spielraum existiert nicht mehr.' };
    }
    this.advanceRoomClock(room);

    const player = room.players.get(params.playerToken);
    if (!player) {
      return { kicked: true, error: 'Du bist nicht mehr in diesem Raum.' };
    }
    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
      player.disconnectTimer = undefined;
    }
    player.connected = true;

    const type = String(params.action.type || '');
    switch (type) {
      case 'sync_state':
        return { state: this.buildRoomStateForPlayer(room, player.id) };

      case 'leave_room':
        this.removePlayerFromRoom(room, player.id, true);
        return { left: true };

      case 'update_name': {
        const clean = this.sanitizeName(String(params.action.name || ''));
        if (clean) {
          player.name = clean;
          this.broadcastRoomState(room);
        }
        return { state: this.buildRoomStateForPlayer(room, player.id) };
      }

      case 'update_profile': {
        const verified = params.action.authToken
          ? await resolveVerifiedAccountProfile(params.action.authToken)
          : null;
        if (
          this.applyProfileUpdate(
            player,
            params.action.name,
            params.action.color,
            params.action.avatar,
            verified
          )
        ) {
          this.broadcastRoomState(room);
        }
        return { state: this.buildRoomStateForPlayer(room, player.id) };
      }

      case 'toggle_ready':
        if (room.phase === 'LOBBY' && !player.isHost) {
          player.isReady = !player.isReady;
          this.broadcastRoomState(room);
        }
        return { state: this.buildRoomStateForPlayer(room, player.id) };

      case 'set_team': {
        const err = this.handleSetTeam(
          room,
          player,
          params.action.team,
          typeof params.action.targetPlayerId === 'string'
            ? params.action.targetPlayerId
            : undefined
        );
        return { state: this.buildRoomStateForPlayer(room, player.id), error: err };
      }

      case 'team_timeout': {
        const err = this.handleTeamTimeout(room, player);
        return { state: this.buildRoomStateForPlayer(room, player.id), error: err };
      }

      case 'update_settings':
        if (!player.isHost) {
          return {
            state: this.buildRoomStateForPlayer(room, player.id),
            error: 'Nur der Host darf Einstellungen ändern.',
          };
        }
        if (room.phase !== 'LOBBY') {
          return {
            state: this.buildRoomStateForPlayer(room, player.id),
            error: 'Einstellungen nur in der Lobby änderbar.',
          };
        }
        room.settings = this.mergeSettings(
          room.settings,
          (params.action.settings as Partial<RoomSettings>) ?? {}
        );
        if (room.settings.teamMode) {
          autoBalanceUnassignedTeams(room.players.values());
        }
        this.broadcastRoomState(room);
        return { state: this.buildRoomStateForPlayer(room, player.id) };

      case 'start_game': {
        if (!player.isHost) {
          return {
            state: this.buildRoomStateForPlayer(room, player.id),
            error: 'Nur der Host kann starten.',
          };
        }
        const startErr = this.startMatch(room);
        return {
          state: this.buildRoomStateForPlayer(room, player.id),
          error: startErr,
        };
      }

      case 'pause_game':
        if (player.isHost) this.pauseMatch(room);
        return { state: this.buildRoomStateForPlayer(room, player.id) };

      case 'resume_game': {
        const canResumeTimeout = Boolean(
          room.teamTimeoutByTeam && player.team === room.teamTimeoutByTeam
        );
        if (player.isHost || canResumeTimeout) this.resumeMatch(room);
        return { state: this.buildRoomStateForPlayer(room, player.id) };
      }

      case 'end_round_early':
        if (player.isHost && (room.phase === 'PLAYING' || room.phase === 'PAUSED')) {
          if (!this.advancePrompt(room)) {
            this.finishMatch(room, 'rounds_finished');
          } else {
            this.startTurn(room);
          }
        }
        return { state: this.buildRoomStateForPlayer(room, player.id) };

      case 'end_game':
        if (player.isHost) this.finishMatch(room, 'ended_by_host');
        return { state: this.buildRoomStateForPlayer(room, player.id) };

      case 'restart_lobby':
        if (player.isHost) this.resetToLobby(room);
        return { state: this.buildRoomStateForPlayer(room, player.id) };

      case 'kick_player': {
        const targetId = String(params.action.targetPlayerId || '');
        if (player.isHost && targetId && targetId !== player.id) {
          this.kickPlayer(room, targetId);
        }
        return { state: this.buildRoomStateForPlayer(room, player.id) };
      }

      case 'submit_word': {
        const wordFeedback = await this.handleWordSubmission(
          room,
          player,
          String(params.action.word || ''),
          true
        );
        return {
          state: this.buildRoomStateForPlayer(room, player.id),
          wordFeedback,
        };
      }

      case 'typing_preview':
        this.handleTypingPreview(room, player, params.action.text);
        return {};

      case 'use_joker': {
        const err = this.handleUseJoker(
          room,
          player,
          String(params.action.jokerId || ''),
          params.action.targetPlayerId ? String(params.action.targetPlayerId) : undefined
        );
        return {
          state: this.buildRoomStateForPlayer(room, player.id),
          error: err,
        };
      }
    }

    return { state: this.buildRoomStateForPlayer(room, player.id) };
  }

  // ==================== CORE ROOM LIFECYCLE ====================

  private async createRoom(
    ws: WebSocket,
    rawName: string,
    playerToken: string,
    partialSettings?: Partial<RoomSettings>,
    profile?: { color?: unknown; avatar?: unknown; authToken?: unknown }
  ): Promise<void> {
    const prev = this.socketToPlayer.get(ws);
    if (prev) {
      const prevRoom = this.rooms.get(prev.roomCode);
      if (prevRoom) this.removePlayerFromRoom(prevRoom, prev.playerId, true);
    }
    const { room, playerId } = await this.createRoomInternal(
      ws,
      rawName,
      playerToken,
      partialSettings,
      profile
    );
    this.socketToPlayer.set(ws, { roomCode: room.code, playerId });
    this.broadcastRoomState(room);
  }

  private async createRoomInternal(
    ws: WebSocket | undefined,
    rawName: string,
    playerToken: string,
    partialSettings?: Partial<RoomSettings>,
    profile?: { color?: unknown; avatar?: unknown; authToken?: unknown }
  ): Promise<{ room: InternalRoom; playerId: string }> {
    let code = generateRoomCode();
    while (this.rooms.has(code) || (await loadRoomStateJson(code))) {
      code = generateRoomCode();
    }

    const settings = this.mergeSettings(DEFAULT_ROOM_SETTINGS, partialSettings ?? {});
    const playerId = playerToken || generateRoomCode();
    const verified = profile?.authToken
      ? await resolveVerifiedAccountProfile(profile.authToken)
      : null;

    const player: InternalPlayer = {
      id: playerId,
      name: this.sanitizeName(rawName) || verified?.displayName || 'Spieler 1',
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
      ws,
    };
    if (verified) applyVerifiedCosmetics(player, verified);

    const room: InternalRoom = {
      code,
      version: 0,
      phase: 'LOBBY',
      roundStage: 'NORMAL',
      finalCheckPendingIds: [],
      settings,
      players: new Map([[playerId, player]]),
      playerOrder: [playerId],
      prompts: [],
      currentRound: 0,
      activePlayerId: null,
      activeTeam: null,
      turnNumber: 0,
      turnsOnCurrentPrompt: 0,
      usedWordsInRound: [],
      usedWordsLowerSet: new Set(),
      eventCounter: 1,
      updatedAt: Date.now(),
    };

    this.rooms.set(code, room);
    this.persistRoomSnapshot(room);
    return { room, playerId };
  }

  private addNewPlayerToRoom(
    room: InternalRoom,
    rawName: string,
    playerToken: string,
    ws: WebSocket | undefined,
    profile?: { color?: unknown; avatar?: unknown; authToken?: unknown },
    verified?: VerifiedAccountProfile | null
  ): InternalPlayer {
    const usedColors = new Set(Array.from(room.players.values()).map((p) => p.color));
    const availableColor =
      pickValidColor(profile?.color) ??
      verified?.color ??
      PLAYER_COLORS.find((c) => !usedColors.has(c)) ??
      PLAYER_COLORS[room.players.size % PLAYER_COLORS.length];
    const usedAvatars = new Set(
      Array.from(room.players.values())
        .map((p) => p.avatar)
        .filter((a): a is AvatarId => Boolean(a))
    );
    const availableAvatar =
      pickValidAvatar(profile?.avatar, verified) ??
      verified?.avatar ??
      LOBBY_BASE_AVATAR_IDS.find((a) => !usedAvatars.has(a)) ??
      LOBBY_BASE_AVATAR_IDS[room.players.size % LOBBY_BASE_AVATAR_IDS.length];

    const playerId = playerToken || generateRoomCode();
    const playerName =
      this.sanitizeName(rawName) || verified?.displayName || `Spieler ${room.players.size + 1}`;
    const isMidGame = room.phase !== 'LOBBY';
    const assignedTeam =
      room.settings.teamMode && !isMidGame ? pickBalancedTeam(room.players.values()) : undefined;

    const player: InternalPlayer = {
      id: playerId,
      name: playerName,
      color: availableColor,
      avatar: availableAvatar,
      team: assignedTeam,
      isHost: room.players.size === 0,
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
      ws,
    };
    if (verified) applyVerifiedCosmetics(player, verified);

    room.players.set(playerId, player);
    room.playerOrder.push(playerId);
    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer);
      room.cleanupTimer = undefined;
    }
    return player;
  }

  private async joinRoom(
    ws: WebSocket,
    rawCode: string,
    rawName: string,
    playerToken: string,
    profile?: { color?: unknown; avatar?: unknown; authToken?: unknown }
  ): Promise<void> {
    const code = rawCode.trim().toUpperCase();
    let room: InternalRoom | undefined;
    try {
      room = await this.ensureRoomLoaded(code);
    } catch (err) {
      if (err instanceof StorageUnavailableError) {
        this.send(ws, {
          type: 'error',
          message: 'Kurzer Speicherfehler – bitte nochmal versuchen.',
        });
        return;
      }
      throw err;
    }
    if (!room) {
      this.send(ws, { type: 'error', message: `Raum „${code}“ nicht gefunden.` });
      return;
    }

    const verified = profile?.authToken
      ? await resolveVerifiedAccountProfile(profile.authToken)
      : null;

    const existing = room.players.get(playerToken);
    if (existing) {
      const wasDisconnected = !existing.connected && !existing.ws;
      if (existing.disconnectTimer) {
        clearTimeout(existing.disconnectTimer);
        existing.disconnectTimer = undefined;
      }
      if (existing.ws && existing.ws !== ws) {
        this.socketToPlayer.delete(existing.ws);
      }
      existing.ws = ws;
      existing.connected = true;
      const cleanName = this.sanitizeName(rawName);
      if (cleanName) existing.name = cleanName;
      const validColor = pickValidColor(profile?.color) ?? verified?.color;
      if (validColor) existing.color = validColor;
      const validAvatar = pickValidAvatar(profile?.avatar, verified) ?? verified?.avatar;
      if (validAvatar) existing.avatar = validAvatar;
      if (verified) applyVerifiedCosmetics(existing, verified);

      this.socketToPlayer.set(ws, { roomCode: code, playerId: existing.id });
      this.advanceRoomClock(room);
      if (wasDisconnected) {
        this.broadcastEvent(room, `${existing.name} ist zurück.`, 'info');
      }
      this.broadcastRoomState(room);
      return;
    }

    if (room.players.size >= room.settings.maxPlayers) {
      this.send(ws, { type: 'error', message: 'Raum ist voll.' });
      return;
    }

    const prev = this.socketToPlayer.get(ws);
    if (prev && prev.roomCode !== code) {
      const prevRoom = this.rooms.get(prev.roomCode);
      if (prevRoom) this.removePlayerFromRoom(prevRoom, prev.playerId, true);
    }

    const player = this.addNewPlayerToRoom(room, rawName, playerToken, ws, profile, verified);
    this.socketToPlayer.set(ws, { roomCode: code, playerId: player.id });
    this.broadcastEvent(room, `${player.name} ist beigetreten.`, 'info');
    this.broadcastRoomState(room);
  }

  private handleDisconnect(ws: WebSocket): void {
    const session = this.socketToPlayer.get(ws);
    if (!session) return;
    this.socketToPlayer.delete(ws);

    const room = this.rooms.get(session.roomCode);
    if (!room) return;
    const player = room.players.get(session.playerId);
    if (!player) return;

    // Ignore close event from a stale socket that has already been superseded
    if (player.ws && player.ws !== ws) return;

    player.connected = false;
    player.ws = undefined;
    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
      player.disconnectTimer = undefined;
    }
    // Never auto-delete players or rooms on socket disconnects; keep room persistent for reconnection
    this.broadcastRoomState(room);
  }

  private removePlayerFromRoom(
    room: InternalRoom,
    playerId: string,
    explicitLeave: boolean
  ): void {
    const player = room.players.get(playerId);
    if (!player) return;

    if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
    if (player.ws) {
      this.socketToPlayer.delete(player.ws);
      if (explicitLeave) {
        this.send(player.ws, {
          type: 'player_event',
          message: 'Raum verlassen.',
          kind: 'info',
        });
      }
    }

    const wasHost = player.isHost;
    const wasActiveTurn = room.activePlayerId === playerId && room.phase === 'PLAYING';
    room.players.delete(playerId);
    room.playerOrder = room.playerOrder.filter((id) => id !== playerId);
    room.finalCheckPendingIds = room.finalCheckPendingIds.filter((id) => id !== playerId);

    if (room.players.size === 0) {
      this.clearTimers(room);
      if (explicitLeave) {
        this.rooms.delete(room.code);
        void deleteRoomStateJson(room.code).catch(() => {});
      } else {
        this.persistRoomSnapshot(room);
      }
      return;
    }

    if (wasHost) {
      const nextHost =
        Array.from(room.players.values()).find((p) => p.connected) ??
        Array.from(room.players.values())[0];
      if (nextHost) {
        nextHost.isHost = true;
        nextHost.isReady = true;
        this.broadcastEvent(room, `${nextHost.name} ist jetzt Host.`, 'info');
      }
    }

    this.broadcastEvent(room, `${player.name} hat den Raum verlassen.`, 'info');

    if (room.settings.teamMode && (room.phase === 'PLAYING' || room.phase === 'PAUSED')) {
      const aliveTeams = this.getAliveTeamIds(room);
      if (aliveTeams.length <= 1) {
        room.winningTeam = aliveTeams[0];
        this.finishMatch(room, 'last_standing');
        return;
      }
      if (wasActiveTurn && room.activeTeam) {
        room.activePlayerId = this.getTeamMembers(room, room.activeTeam)[0]?.id ?? null;
      }
      this.broadcastRoomState(room);
      return;
    }

    if (wasActiveTurn) {
      room.typingPreview = undefined;
      const alive = this.getAlivePlayers(room);
      const participants = this.getParticipantCount(room);
      if (room.roundStage === 'FINAL_CHECK' && room.finalCheckPendingIds.length > 0) {
        this.startTurn(room, room.finalCheckPendingIds[0]);
        return;
      }
      if (participants >= 2 && alive.length <= 1) {
        this.finishMatch(room);
        return;
      }
      if (room.roundStage === 'FINAL_CHECK') {
        if (!this.advancePrompt(room)) {
          this.finishMatch(room);
          return;
        }
      }
      this.startTurn(room);
      return;
    }

    if (room.phase === 'PLAYING' && room.roundStage !== 'FINAL_CHECK') {
      const alive = this.getAlivePlayers(room);
      if (this.getParticipantCount(room) >= 2 && alive.length <= 1) {
        this.finishMatch(room);
        return;
      }
    }

    this.broadcastRoomState(room);
  }

  private kickPlayer(room: InternalRoom, targetId: string): void {
    const target = room.players.get(targetId);
    if (!target) return;
    if (target.ws) {
      this.send(target.ws, {
        type: 'kicked',
        reason: 'Du wurdest vom Host entfernt.',
      });
    }
    this.removePlayerFromRoom(room, targetId, false);
  }

  private clearTimers(room: InternalRoom): void {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = undefined;
    }
    if (room.countdownTimer) {
      clearTimeout(room.countdownTimer);
      room.countdownTimer = undefined;
    }
    if (room.teamTimeoutTimer) {
      clearTimeout(room.teamTimeoutTimer);
      room.teamTimeoutTimer = undefined;
    }
  }

  private handleSetTeam(
    room: InternalRoom,
    player: InternalPlayer,
    rawTeam: unknown,
    targetPlayerId?: string
  ): string | undefined {
    if (room.phase !== 'LOBBY') return 'Teams können nur in der Lobby gewechselt werden.';
    if (!room.settings.teamMode) return 'Teammodus ist nicht aktiviert.';
    if (!isValidTeamId(rawTeam)) return 'Ungültiges Team.';
    const targetId = targetPlayerId && targetPlayerId.length > 0 ? targetPlayerId : player.id;
    if (targetId !== player.id && !player.isHost) {
      return 'Nur der Host kann andere Spieler verschieben.';
    }
    const target = room.players.get(targetId);
    if (!target) return 'Spieler nicht gefunden.';
    if (target.team !== rawTeam) {
      target.team = rawTeam;
      this.broadcastRoomState(room);
    }
    return undefined;
  }

  private handleTeamTimeout(room: InternalRoom, player: InternalPlayer): string | undefined {
    if (!room.settings.teamMode || !room.teams) return 'Team-Auszeit ist nur im Teammodus verfügbar.';
    if (room.phase !== 'PLAYING' || player.isSpectator || !player.team) {
      return 'Auszeit nur während des laufenden Spiels möglich.';
    }
    const team = room.teams[player.team];
    if (!team || team.timeoutsRemaining <= 0) {
      return 'Euer Team hat seine Auszeit bereits verbraucht.';
    }
    team.timeoutsRemaining -= 1;
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = undefined;
    }
    if (room.teamTimeoutTimer) {
      clearTimeout(room.teamTimeoutTimer);
      room.teamTimeoutTimer = undefined;
    }
    const now = Date.now();
    room.pausedRemainingMs = Math.max(1500, (room.turnEndsAt ?? now) - now);
    room.turnEndsAt = undefined;
    room.typingPreview = undefined;
    room.phase = 'PAUSED';
    room.teamTimeoutEndsAt = now + TEAM_TIMEOUT_MS;
    room.teamTimeoutByTeam = team.id;
    const msg = `${team.name} nimmt eine 30s-Auszeit zum Besprechen!`;
    room.lastTurnEvent = {
      id: room.eventCounter++,
      type: 'team_timeout',
      playerId: player.id,
      playerName: team.name,
      message: msg,
    };
    this.broadcastEvent(room, msg, 'warning');
    this.broadcastRoomState(room);
    room.teamTimeoutTimer = setTimeout(() => {
      if (room.phase === 'PAUSED' && room.teamTimeoutEndsAt) {
        this.resumeMatch(room);
      }
    }, TEAM_TIMEOUT_MS);
    return undefined;
  }

  private getTeamMembers(room: InternalRoom, team: TeamId): InternalPlayer[] {
    return room.playerOrder
      .map((id) => room.players.get(id))
      .filter((p): p is InternalPlayer => p !== undefined && !p.isSpectator && p.team === team);
  }

  private getAliveTeamIds(room: InternalRoom): TeamId[] {
    if (!room.teams) return [];
    const alive: TeamId[] = [];
    for (const id of ['A', 'B'] as TeamId[]) {
      if (room.teams[id].lives > 0 && this.getTeamMembers(room, id).length > 0) {
        alive.push(id);
      }
    }
    return alive;
  }

  private canPlayerActOnTurn(room: InternalRoom, player: InternalPlayer): boolean {
    if (room.phase !== 'PLAYING' || player.eliminated || player.isSpectator) return false;
    if (room.settings.teamMode && room.activeTeam) {
      return player.team === room.activeTeam;
    }
    return room.activePlayerId === player.id;
  }

  private startMatch(room: InternalRoom): string | undefined {
    if (room.phase !== 'LOBBY') {
      return 'Das Spiel läuft bereits.';
    }
    const allPlayers = Array.from(room.players.values());
    if (room.settings.teamMode) {
      if (allPlayers.length < MIN_TEAM_PLAYERS) {
        return `Für eine Teamrunde müssen mindestens ${MIN_TEAM_PLAYERS} Spieler in der Lobby sein.`;
      }
      autoBalanceUnassignedTeams(allPlayers);
      const countA = allPlayers.filter((p) => p.team === 'A').length;
      const countB = allPlayers.filter((p) => p.team === 'B').length;
      if (countA === 0 || countB === 0) {
        return 'In beiden Teams muss mindestens 1 Spieler sein.';
      }
    }
    const unready = getUnreadyLobbyPlayers(allPlayers);
    if (unready.length > 0) {
      return formatNotReadyError(unready);
    }

    this.clearTimers(room);

    // Prepare enough prompts for long matches
    const promptSettings = {
      ...room.settings,
      totalRounds: Math.max(room.settings.totalRounds, 50),
    };
    room.prompts = selectPromptsForMatch(promptSettings);
    room.currentRound = 1;
    room.turnNumber = 0;
    room.turnsOnCurrentPrompt = 0;
    room.roundStage = 'NORMAL';
    room.finalCheckPendingIds = [];
    room.usedWordsInRound = [];
    room.usedWordsLowerSet.clear();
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

    for (const p of room.players.values()) {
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
    room.countdownEndsAt = Date.now() + 2500;
    room.turnEndsAt = undefined;
    room.turnDurationMs = undefined;
    room.pausedRemainingMs = undefined;
    this.broadcastRoomState(room);

    room.countdownTimer = setTimeout(() => {
      if (room.phase !== 'COUNTDOWN') return;
      room.phase = 'PLAYING';
      room.countdownEndsAt = undefined;
      this.startTurn(room);
    }, 2500);
    return undefined;
  }

  private getParticipantCount(room: InternalRoom): number {
    let count = 0;
    for (const p of room.players.values()) {
      if (!p.isSpectator) count += 1;
    }
    return count;
  }

  private getAlivePlayers(room: InternalRoom): InternalPlayer[] {
    const alive: InternalPlayer[] = [];
    for (const pid of room.playerOrder) {
      const p = room.players.get(pid);
      if (p && !p.eliminated && !p.isSpectator) {
        alive.push(p);
      }
    }
    return alive;
  }

  private isSafeThisRound(room: InternalRoom, player: InternalPlayer): boolean {
    return room.currentRound > 0 && player.safeForPromptRound === room.currentRound;
  }

  private getEligiblePlayers(room: InternalRoom): InternalPlayer[] {
    return this.getAlivePlayers(room).filter((p) => !this.isSafeThisRound(room, p));
  }

  private getAliveOrderedIdsAfter(room: InternalRoom, afterId: string): string[] {
    const total = room.playerOrder.length;
    if (total === 0) return [];
    const startIdx = Math.max(0, room.playerOrder.indexOf(afterId));
    const ids: string[] = [];
    for (let offset = 1; offset <= total; offset++) {
      const cid = room.playerOrder[(startIdx + offset) % total];
      const c = room.players.get(cid);
      if (c && !c.eliminated && !c.isSpectator && !this.isSafeThisRound(room, c) && cid !== afterId) {
        ids.push(cid);
      }
    }
    return ids;
  }

  private pickNextAlivePlayerId(room: InternalRoom): string | null {
    const eligible = this.getEligiblePlayers(room);
    if (eligible.length === 0) return null;

    if (!room.activePlayerId) {
      return eligible[0].id;
    }

    const currentIdx = room.playerOrder.indexOf(room.activePlayerId);
    const total = room.playerOrder.length;
    for (let offset = 1; offset <= total; offset++) {
      const candidateId = room.playerOrder[(currentIdx + offset) % total];
      const candidate = room.players.get(candidateId);
      if (candidate && !candidate.eliminated && !candidate.isSpectator && !this.isSafeThisRound(room, candidate)) {
        return candidate.id;
      }
    }
    return eligible[0].id;
  }

  private advanceAfterTurnCompleted(room: InternalRoom, actingPlayerId: string, viaPass = false): void {
    const participants = this.getParticipantCount(room);

    if (room.roundStage === 'FINAL_CHECK') {
      room.finalCheckPendingIds = room.finalCheckPendingIds.filter((id) => {
        if (id === actingPlayerId) return false;
        const p = room.players.get(id);
        return p !== undefined && !p.eliminated && !p.isSpectator && !this.isSafeThisRound(room, p);
      });

      if (room.finalCheckPendingIds.length > 0) {
        this.startTurn(room, room.finalCheckPendingIds[0]);
        return;
      }

      const alive = this.getAlivePlayers(room);
      if ((participants >= 2 && alive.length <= 1) || alive.length === 0) {
        this.finishMatch(room, 'last_standing');
        return;
      }
      if (!this.advancePrompt(room)) {
        this.finishMatch(room, 'rounds_finished');
        return;
      }
      this.startTurn(room);
      return;
    }

    const alive = this.getAlivePlayers(room);
    if (alive.length === 0 || (participants >= 2 && alive.length <= 1)) {
      this.finishMatch(room, 'last_standing');
      return;
    }

    const eligible = this.getEligiblePlayers(room);
    if (eligible.length === 0) {
      if (!this.advancePrompt(room)) {
        this.finishMatch(room, 'rounds_finished');
        return;
      }
      this.startTurn(room);
      return;
    }

    if (participants >= 2 && eligible.length === 1) {
      if (eligible[0].id === actingPlayerId) {
        // Sole remaining non-safe player just finished their turn (or passed): move to next prompt
        if (!this.advancePrompt(room)) {
          this.finishMatch(room, 'rounds_finished');
          return;
        }
        this.startTurn(room);
        return;
      }
      // Everyone else is safe: give the sole remaining player 1 fair check turn
      room.roundStage = 'FINAL_CHECK';
      room.finalCheckPendingIds = [eligible[0].id];
      this.broadcastEvent(
        room,
        `${eligible[0].name}: Alle anderen sind sicher – noch 1 Wort!`,
        'warning'
      );
      this.startTurn(room, eligible[0].id);
      return;
    }

    if (viaPass && eligible.length === 1) {
      if (!this.advancePrompt(room)) {
        this.finishMatch(room, 'rounds_finished');
        return;
      }
      this.startTurn(room);
      return;
    }

    this.startTurn(room);
  }

  private startTeamTurn(room: InternalRoom, forcedTeam?: TeamId): void {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = undefined;
    }
    if (room.teamTimeoutTimer) {
      clearTimeout(room.teamTimeoutTimer);
      room.teamTimeoutTimer = undefined;
    }
    if (!room.teams) {
      room.teams = createInitialTeams(room.settings.startingLives);
    }
    const aliveTeams = this.getAliveTeamIds(room);
    if (aliveTeams.length <= 1) {
      room.winningTeam = aliveTeams[0];
      this.finishMatch(room, 'last_standing');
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
    const members = this.getTeamMembers(room, nextTeam);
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
    room.turnEndsAt = Date.now() + turnMs;
    room.pausedRemainingMs = undefined;
    room.teamTimeoutEndsAt = undefined;
    room.teamTimeoutByTeam = undefined;
    room.pendingValidationTurn = undefined;
    room.pendingValidationUntil = undefined;

    for (const p of room.players.values()) {
      if (p.isSpectator || p.eliminated) {
        p.roundStatus = 'ausgeschieden';
      } else if (p.team === nextTeam) {
        p.roundStatus = 'aktiv';
        p.wrongAttemptsThisRound = 0;
      } else {
        p.roundStatus = 'wartend';
      }
    }
    this.broadcastRoomState(room);
    room.turnTimer = setTimeout(() => {
      this.handleTurnTimeout(room);
    }, turnMs);
  }

  private advanceAfterTeamTurn(room: InternalRoom, actingTeam: TeamId): void {
    const opp = otherTeamId(actingTeam);
    if (room.roundStage === 'FINAL_CHECK') {
      const aliveTeams = this.getAliveTeamIds(room);
      if (aliveTeams.length <= 1) {
        room.winningTeam = aliveTeams[0];
        this.finishMatch(room, 'last_standing');
        return;
      }
      if (!this.advancePrompt(room)) {
        this.finishMatch(room, 'rounds_finished');
        return;
      }
      this.startTeamTurn(room, opp);
      return;
    }
    this.startTeamTurn(room, opp);
  }

  private startTurn(room: InternalRoom, forcedNextId?: string): void {
    if (room.settings.teamMode) {
      const forcedTeam =
        forcedNextId && isValidTeamId(forcedNextId)
          ? forcedNextId
          : forcedNextId
            ? room.players.get(forcedNextId)?.team
            : undefined;
      this.startTeamTurn(room, forcedTeam);
      return;
    }

    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = undefined;
    }

    room.finalCheckPendingIds = room.finalCheckPendingIds.filter((id) => {
      const p = room.players.get(id);
      return p !== undefined && !p.eliminated && !p.isSpectator && !this.isSafeThisRound(room, p);
    });

    const alive = this.getAlivePlayers(room);
    const participants = this.getParticipantCount(room);
    if (
      room.roundStage !== 'FINAL_CHECK' &&
      (alive.length === 0 || (participants >= 2 && alive.length <= 1))
    ) {
      this.finishMatch(room, 'last_standing');
      return;
    }

    const forcedPlayer = forcedNextId ? room.players.get(forcedNextId) : undefined;
    let nextPlayerId =
      forcedPlayer && !forcedPlayer.eliminated && !forcedPlayer.isSpectator && !this.isSafeThisRound(room, forcedPlayer)
        ? forcedPlayer.id
        : room.roundStage === 'FINAL_CHECK' && room.finalCheckPendingIds.length > 0
          ? room.finalCheckPendingIds[0]
          : this.pickNextAlivePlayerId(room);

    if (!nextPlayerId) {
      if (this.advancePrompt(room)) {
        nextPlayerId = this.pickNextAlivePlayerId(room);
      }
    }

    if (!nextPlayerId) {
      this.finishMatch(room, 'rounds_finished');
      return;
    }

    if (room.activePlayerId && room.activePlayerId !== nextPlayerId) {
      room.previousActivePlayerId = room.activePlayerId;
    }
    room.activePlayerId = nextPlayerId;
    room.turnNumber += 1;
    room.phase = 'PLAYING';
    room.typingPreview = undefined;
    const nextPlayer = room.players.get(nextPlayerId);
    if (nextPlayer && nextPlayer.inkedTurn === -1) {
      nextPlayer.inkedTurn = room.turnNumber;
    }
    const baseTurnMs = room.settings.turnDurationSec * 1000;
    const penaltyMs = nextPlayer?.timePenaltyMs ? Math.max(0, nextPlayer.timePenaltyMs) : 0;
    if (nextPlayer && penaltyMs > 0) {
      nextPlayer.timePenaltyMs = 0;
    }
    const turnMs =
      penaltyMs > 0 ? Math.max(MIN_TURN_AFTER_PENALTY_MS, baseTurnMs - penaltyMs) : baseTurnMs;
    room.turnDurationMs = turnMs;
    room.turnEndsAt = Date.now() + turnMs;
    room.pausedRemainingMs = undefined;
    room.pendingValidationTurn = undefined;
    room.pendingValidationUntil = undefined;

    for (const p of room.players.values()) {
      if (p.eliminated) {
        p.roundStatus = 'ausgeschieden';
      } else if (p.id === nextPlayerId) {
        p.roundStatus = 'aktiv';
        p.wrongAttemptsThisRound = 0;
      } else {
        p.roundStatus = 'wartend';
      }
    }

    this.broadcastRoomState(room);

    room.turnTimer = setTimeout(() => {
      this.handleTurnTimeout(room);
    }, turnMs);
  }

  private handleTurnTimeout(room: InternalRoom): void {
    if (room.phase !== 'PLAYING' || (!room.activePlayerId && !room.activeTeam)) return;
    if (
      room.pendingValidationTurn === room.turnNumber &&
      room.pendingValidationUntil &&
      Date.now() < room.pendingValidationUntil
    ) {
      if (room.turnTimer) clearTimeout(room.turnTimer);
      room.turnTimer = setTimeout(() => {
        this.handleTurnTimeout(room);
      }, Math.max(150, room.pendingValidationUntil - Date.now()));
      return;
    }
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = undefined;
    }

    if (room.settings.teamMode && room.teams && room.activeTeam) {
      const teamId = room.activeTeam;
      const team = room.teams[teamId];
      const opp = otherTeamId(teamId);
      room.typingPreview = undefined;
      team.lives = Math.max(0, team.lives - 1);
      team.extraTurnsOwed = 0;
      const members = this.getTeamMembers(room, teamId);
      for (const m of members) m.streak = 0;
      const isOut = team.lives <= 0;
      if (isOut) {
        for (const m of members) {
          m.eliminated = true;
          m.roundStatus = 'ausgeschieden';
        }
      } else if (members.length > 0) {
        const pick = members[Math.floor(Math.random() * members.length)];
        const catchUp = maybeAwardJokerOnLifeLost({
          enableJokers: Boolean(room.settings.enableJokers),
          currentJokers: pick.jokers,
          livesRemaining: team.lives,
          participantCount: this.getParticipantCount(room),
          teamMode: true,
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
        this.broadcastEvent(room, `${team.name} hat kein Leben mehr!`, 'error');
        this.finishMatch(room, 'last_standing');
        return;
      }
      if (room.roundStage === 'NORMAL') {
        room.roundStage = 'FINAL_CHECK';
        this.broadcastEvent(
          room,
          `${team.name} verliert 1 Leben! Letzte Chance für ${room.teams[opp].name}!`,
          'warning'
        );
        this.startTeamTurn(room, opp);
        return;
      }
      this.broadcastEvent(room, `${team.name} verliert auch 1 Leben!`, 'error');
      if (!this.advancePrompt(room)) {
        this.finishMatch(room, 'rounds_finished');
        return;
      }
      this.startTeamTurn(room, opp);
      return;
    }

    const active = room.activePlayerId ? room.players.get(room.activePlayerId) : undefined;
    if (!active) {
      this.startTurn(room);
      return;
    }

    room.typingPreview = undefined;
    active.lives = Math.max(0, active.lives - 1);
    active.streak = 0;
    active.extraTurnsOwed = 0;
    const isOut = active.lives <= 0;
    if (isOut) {
      active.eliminated = true;
      active.roundStatus = 'ausgeschieden';
    } else {
      const catchUpJoker = maybeAwardJokerOnLifeLost({
        enableJokers: Boolean(room.settings.enableJokers),
        currentJokers: active.jokers,
        livesRemaining: active.lives,
        participantCount: this.getParticipantCount(room),
      });
      if (catchUpJoker) {
        active.jokers.push(catchUpJoker);
      }
    }

    room.lastTurnEvent = {
      id: room.eventCounter++,
      type: isOut ? 'eliminated' : 'life_lost',
      playerId: active.id,
      playerName: active.name,
      remainingLives: active.lives,
    };

    const participants = this.getParticipantCount(room);

    if (room.roundStage === 'NORMAL') {
      const pending = this.getAliveOrderedIdsAfter(room, active.id);
      if (participants >= 2 && pending.length > 0) {
        room.roundStage = 'FINAL_CHECK';
        room.finalCheckPendingIds = pending;
        this.broadcastEvent(
          room,
          isOut
            ? `${active.name} ist raus! Letzte Chance für die anderen...`
            : `${active.name} verliert 1 ❤️! Zieh jetzt nach!`,
          'warning'
        );
        this.startTurn(room, pending[0]);
        return;
      }

      this.broadcastEvent(
        room,
        isOut
          ? `${active.name} hat kein Leben mehr und ist ausgeschieden!`
          : `${active.name} verliert 1 Leben!`,
        isOut ? 'error' : 'warning'
      );

      const alive = this.getAlivePlayers(room);
      if ((participants >= 2 && alive.length <= 1) || alive.length === 0) {
        this.finishMatch(room);
        return;
      }

      const hasMorePrompts = this.advancePrompt(room);
      if (!hasMorePrompts) {
        this.finishMatch(room);
        return;
      }
      this.startTurn(room);
      return;
    }

    // In FINAL_CHECK: remove timed-out player and continue pending checks or finish question
    room.finalCheckPendingIds = room.finalCheckPendingIds.filter((id) => id !== active.id);
    this.broadcastEvent(
      room,
      isOut
        ? `${active.name} hat nicht nachgezogen und ist raus!`
        : `${active.name} verliert auch 1 ❤️!`,
      'error'
    );

    room.finalCheckPendingIds = room.finalCheckPendingIds.filter((id) => {
      const p = room.players.get(id);
      return p !== undefined && !p.eliminated && !p.isSpectator;
    });

    if (room.finalCheckPendingIds.length > 0) {
      this.startTurn(room, room.finalCheckPendingIds[0]);
      return;
    }

    const alive = this.getAlivePlayers(room);
    if ((participants >= 2 && alive.length <= 1) || alive.length === 0) {
      this.finishMatch(room);
      return;
    }

    const hasMorePrompts = this.advancePrompt(room);
    if (!hasMorePrompts) {
      this.finishMatch(room);
      return;
    }

    this.startTurn(room);
  }

  private advancePrompt(room: InternalRoom): boolean {
    if (room.currentRound >= room.settings.totalRounds) {
      return false;
    }
    room.currentRound += 1;
    room.turnsOnCurrentPrompt = 0;
    room.roundStage = 'NORMAL';
    room.finalCheckPendingIds = [];
    room.typingPreview = undefined;
    room.usedWordsInRound = [];
    room.usedWordsLowerSet.clear();
    for (const p of room.players.values()) {
      p.myAcceptedInPrompt = [];
    }
    return true;
  }

  private pauseMatch(room: InternalRoom): void {
    if (room.phase !== 'PLAYING' || !room.turnEndsAt) return;
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = undefined;
    }

    room.pausedRemainingMs = Math.max(1000, room.turnEndsAt - Date.now());
    room.turnEndsAt = undefined;
    room.typingPreview = undefined;
    room.teamTimeoutEndsAt = undefined;
    room.teamTimeoutByTeam = undefined;
    room.phase = 'PAUSED';
    this.broadcastEvent(room, 'Spiel pausiert.', 'warning');
    this.broadcastRoomState(room);
  }

  private resumeMatch(room: InternalRoom): void {
    if (room.phase !== 'PAUSED' || !room.pausedRemainingMs) return;
    if (room.teamTimeoutTimer) {
      clearTimeout(room.teamTimeoutTimer);
      room.teamTimeoutTimer = undefined;
    }
    const remaining = room.pausedRemainingMs;
    room.pausedRemainingMs = undefined;
    room.teamTimeoutEndsAt = undefined;
    room.teamTimeoutByTeam = undefined;
    room.turnEndsAt = Date.now() + remaining;
    room.phase = 'PLAYING';
    this.broadcastEvent(room, 'Weiter geht’s!', 'success');
    this.broadcastRoomState(room);

    room.turnTimer = setTimeout(() => {
      this.handleTurnTimeout(room);
    }, remaining);
  }

  private async handleWordSubmission(
    room: InternalRoom,
    player: InternalPlayer,
    rawWord: string,
    viaHttp = false
  ): Promise<WordValidationResult | undefined> {
    if (room.phase !== 'PLAYING') return undefined;

    if (!this.canPlayerActOnTurn(room, player)) {
      const fb: WordValidationResult = {
        accepted: false,
        word: rawWord,
        normalizedWord: rawWord,
        rarityTier: 'ungueltig',
        points: 0,
        depthMeters: 0,
        reason: room.settings.teamMode
          ? 'Warte kurz – dein Team ist gerade nicht am Zug!'
          : 'Warte kurz – du bist gerade nicht am Zug!',
      };
      if (!viaHttp) this.send(player.ws, { type: 'word_feedback', result: fb });
      return fb;
    }

    const now = Date.now();
    if (now - player.lastSubmitAt < 80) return undefined;
    player.lastSubmitAt = now;

    const clean = rawWord.replace(/\s+/g, ' ').trim();
    if (!clean) return undefined;

    // Prevent repeating any word already accepted in this prompt
    const lower = clean.toLowerCase();
    if (room.usedWordsLowerSet.has(lower)) {
      player.wrongAttemptsThisRound += 1;
      const fb: WordValidationResult = {
        accepted: false,
        word: clean,
        normalizedWord: clean,
        rarityTier: 'ungueltig',
        points: 0,
        depthMeters: 0,
        reason: `„${clean}“ wurde in dieser Runde schon genannt – nimm ein anderes!`,
      };
      if (!viaHttp) this.send(player.ws, { type: 'word_feedback', result: fb });
      return fb;
    }

    const submittedTurnNumber = room.turnNumber;
    const prompt = room.prompts[(room.currentRound - 1) % room.prompts.length];
    if (!prompt) return undefined;

    const pendingUntil = Math.max(Date.now() + 3000, (room.pendingValidationUntil ?? 0) + 1);
    room.pendingValidationTurn = submittedTurnNumber;
    room.pendingValidationUntil = pendingUntil;

    let result: WordValidationResult | null = null;
    try {
      result = await validateWordForPrompt(clean, prompt, room.settings);
    } catch {
      result = null;
    } finally {
      if (
        room.pendingValidationTurn === submittedTurnNumber &&
        room.pendingValidationUntil === pendingUntil
      ) {
        room.pendingValidationTurn = undefined;
        room.pendingValidationUntil = undefined;
      }
    }

    if (!result) {
      const fb: WordValidationResult = {
        accepted: false,
        word: clean,
        normalizedWord: clean,
        rarityTier: 'ungueltig',
        points: 0,
        depthMeters: 0,
        reason: 'Prüfung fehlgeschlagen – versuch ein anderes Wort!',
      };
      if (!viaHttp) this.send(player.ws, { type: 'word_feedback', result: fb });
      this.advanceRoomClock(room);
      return fb;
    }

    // Re-check phase & turn in case game was paused, ended, or turn already advanced
    if (
      room.phase !== 'PLAYING' ||
      !this.canPlayerActOnTurn(room, player) ||
      room.turnNumber !== submittedTurnNumber
    ) {
      return undefined;
    }

    if (!result.accepted) {
      // Wrong answer: player stays active while time remains; if time expired during check, finalize now
      player.wrongAttemptsThisRound += 1;
      if (!viaHttp) this.send(player.ws, { type: 'word_feedback', result });
      this.advanceRoomClock(room);
      return result;
    }

    const normalizedLower = result.normalizedWord.replace(/\s+/g, ' ').trim().toLowerCase();
    if (room.usedWordsLowerSet.has(normalizedLower)) {
      player.wrongAttemptsThisRound += 1;
      const dupFb: WordValidationResult = {
        accepted: false,
        word: clean,
        normalizedWord: result.normalizedWord,
        rarityTier: 'ungueltig',
        points: 0,
        depthMeters: 0,
        reason: `„${result.normalizedWord}“ wurde schon genannt – nimm ein anderes!`,
      };
      if (!viaHttp) this.send(player.ws, { type: 'word_feedback', result: dupFb });
      this.advanceRoomClock(room);
      return dupFb;
    }

    // Accepted! Clear timer immediately and pass turn to next player!
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = undefined;
    }

    void recordWordAttemptStatAsync(
      player.id,
      player.name,
      true,
      result.normalizedWord,
      result.points,
      result.rarityTier === 'krillion'
    ).catch(() => {});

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
    room.usedWordsLowerSet.add(normalizedLower);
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
    player.streak += 1;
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
    if (finalResult.rarityTier === 'krillion') {
      player.krillionCount += 1;
    }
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

    const awardedJoker = maybeAwardJokerOnAcceptedWord({
      enableJokers: Boolean(room.settings.enableJokers),
      currentJokers: player.jokers,
      tier: finalResult.rarityTier,
      lives: activeTeamObj ? activeTeamObj.lives : player.lives,
      participantCount: this.getParticipantCount(room),
      teamMode: Boolean(room.settings.teamMode),
    });
    if (awardedJoker) {
      player.jokers.push(awardedJoker);
    }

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

    if (!viaHttp) this.send(player.ws, { type: 'word_feedback', result: finalResult });

    const targetDepth = room.settings.targetDepthMeters;
    if (activeTeamObj) {
      if (targetDepth > 0 && activeTeamObj.depthMeters >= targetDepth) {
        room.winningTeam = activeTeamObj.id;
        room.winnerId = player.id;
        this.broadcastEvent(
          room,
          `${activeTeamObj.name} erreicht ${targetDepth.toLocaleString('de-DE')} m und gewinnt!`,
          'success'
        );
        this.finishMatch(room, 'depth_reached');
        return finalResult;
      }
      if (activeTeamObj.extraTurnsOwed > 0) {
        activeTeamObj.extraTurnsOwed -= 1;
        this.broadcastEvent(room, `Doppelzug! ${activeTeamObj.name} muss noch einmal ran!`, 'warning');
        this.startTeamTurn(room, activeTeamObj.id);
        return finalResult;
      }
      this.advanceAfterTeamTurn(room, activeTeamObj.id);
      return finalResult;
    }

    if (targetDepth > 0 && player.depthMeters >= targetDepth) {
      room.winnerId = player.id;
      this.broadcastEvent(
        room,
        `${player.name} erreicht ${targetDepth.toLocaleString('de-DE')} m und gewinnt!`,
        'success'
      );
      this.finishMatch(room, 'depth_reached');
      return finalResult;
    }

    if (player.extraTurnsOwed > 0 && !this.isSafeThisRound(room, player)) {
      player.extraTurnsOwed -= 1;
      this.broadcastEvent(room, `Doppelzug! ${player.name} muss noch einmal ran!`, 'warning');
      this.startTurn(room, player.id);
      return finalResult;
    }

    this.advanceAfterTurnCompleted(room, player.id, false);
    return finalResult;
  }

  private handleTypingPreview(room: InternalRoom, player: InternalPlayer, rawText: unknown): void {
    if (!this.canPlayerActOnTurn(room, player)) return;
    const text = sanitizeTypingText(rawText);
    const prev = room.typingPreview;
    if (prev && prev.playerId === player.id && prev.turnNumber === room.turnNumber && prev.text === text) {
      return;
    }
    const preview: TypingPreviewState = {
      playerId: player.id,
      playerName: player.name,
      text,
      turnNumber: room.turnNumber,
      updatedAt: Date.now(),
    };
    room.typingPreview = preview;
    for (const other of room.players.values()) {
      if (other.id !== player.id && other.ws) {
        this.send(other.ws, { type: 'typing_preview', preview });
      }
    }
  }

  private applyProfileUpdate(
    player: InternalPlayer,
    rawName: unknown,
    rawColor: unknown,
    rawAvatar: unknown,
    verified?: VerifiedAccountProfile | null
  ): boolean {
    let changed = false;
    if (verified && applyVerifiedCosmetics(player, verified)) {
      changed = true;
    }
    if (typeof rawName === 'string') {
      const clean = this.sanitizeName(rawName);
      if (clean && clean !== player.name) {
        player.name = clean;
        changed = true;
      }
    }
    const validColor = pickValidColor(rawColor);
    if (validColor && validColor !== player.color) {
      player.color = validColor;
      changed = true;
    }
    const validAvatar = pickValidAvatar(rawAvatar, verified);
    if (validAvatar && validAvatar !== player.avatar) {
      player.avatar = validAvatar;
      changed = true;
    }
    return changed;
  }

  private handleUseJoker(
    room: InternalRoom,
    player: InternalPlayer,
    jokerId: string,
    targetPlayerId?: string
  ): string | undefined {
    if (!room.settings.enableJokers) {
      return 'Joker sind in dieser Runde deaktiviert.';
    }
    if (room.phase !== 'PLAYING') {
      return 'Joker können nur während eines laufenden Zugs eingesetzt werden.';
    }
    if (player.eliminated || player.isSpectator) {
      return 'Ausgeschiedene Spieler können keine Joker nutzen.';
    }
    const idx = player.jokers.findIndex((j) => j.id === jokerId);
    if (idx === -1) {
      return 'Dieser Joker wurde bereits eingesetzt.';
    }

    const joker = player.jokers[idx];
    const jokerType: JokerType = joker.type;
    const now = Date.now();
    if (room.settings.teamMode && room.teams && player.team) {
      const ownTeam = room.teams[player.team];
      const oppId = otherTeamId(player.team);
      const oppTeam = room.teams[oppId];
      const isTeamTurn = room.activeTeam === player.team;
      if (jokerType === 'reverse_order' || jokerType === 'safe_round' || jokerType === 'chaos_shuffle') {
        return 'Dieser Joker ist in Teamrunden nicht verfügbar.';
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
        return 'Diesen Joker kannst du nur einsetzen, wenn dein Team dran ist.';
      }
      if (jokerType === 'swap_prompt' && room.prompts.length <= 1) {
        return 'Keine andere Frage zum Tauschen verfügbar.';
      }
      if (jokerType === 'extra_life' && ownTeam.lives >= MAX_PLAYER_LIVES) {
        return `Euer Team hat bereits ${MAX_PLAYER_LIVES} Leben.`;
      }
      if (jokerType === 'double_points' && ownTeam.doublePointsActive) {
        return '2× Tiefe ist für euer Team bereits aktiv!';
      }
      if (jokerType === 'double_turn' && oppTeam.extraTurnsOwed >= 1) {
        return `${oppTeam.name} ist schon im Doppelzug.`;
      }
      if (
        jokerType === 'ink_cloud' &&
        (oppTeam.inkedTurn === -1 || oppTeam.inkedTurn === room.turnNumber)
      ) {
        return `${oppTeam.name} steckt bereits in einer Tintenwolke.`;
      }
      const activeRemaining = room.turnEndsAt ? Math.max(0, room.turnEndsAt - now) : 0;
      if (jokerType === 'time_pressure') {
        if (room.activeTeam === oppId && activeRemaining <= MIN_TURN_AFTER_PENALTY_MS) {
          return `${oppTeam.name} hat kaum noch Zeit übrig.`;
        }
        if (room.activeTeam !== oppId && oppTeam.timePenaltyMs > 0) {
          return `${oppTeam.name} steht bereits unter Zeitdruck.`;
        }
      }
      if (jokerType === 'point_steal' && oppTeam.score <= 0) {
        return `${oppTeam.name} hat noch keine Tiefe zum Klauen.`;
      }
      if (jokerType === 'robin_hood' && oppTeam.score <= ownTeam.score) {
        return `${oppTeam.name} liegt nicht in Führung.`;
      }
      const enemyWithJokers =
        jokerType === 'joker_heist'
          ? Array.from(room.players.values()).filter(
              (p) => p.team === oppId && !p.isSpectator && !p.eliminated && p.jokers.length > 0
            )
          : [];
      if (jokerType === 'joker_heist' && enemyWithJokers.length === 0) {
        return 'Niemand im gegnerischen Team hat gerade einen Joker.';
      }
      if (jokerType === 'earthquake' && oppTeam.score <= 0) {
        return `${oppTeam.name} hat noch keine Tiefe.`;
      }
      player.jokers.splice(idx, 1);
      player.jokersUsedCount = (player.jokersUsedCount ?? 0) + 1;
      let stolenFrom: InternalPlayer | undefined;
      let stolenJokerType: JokerType | undefined;
      if (jokerType === 'joker_heist') {
        const chosen =
          (targetPlayerId ? enemyWithJokers.find((p) => p.id === targetPlayerId) : undefined) ??
          enemyWithJokers[Math.floor(Math.random() * enemyWithJokers.length)];
        if (chosen && chosen.jokers.length > 0) {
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
        this.advanceAfterTeamTurn(room, ownTeam.id);
        return undefined;
      }
      if (jokerType === 'extra_life') {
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
        if (room.turnTimer) clearTimeout(room.turnTimer);
        room.turnTimer = setTimeout(() => this.handleTurnTimeout(room), nextRem);
      } else if (jokerType === 'time_pressure') {
        if (appliedImmediately && room.turnEndsAt) {
          const nextRem = Math.max(MIN_TURN_AFTER_PENALTY_MS, Math.max(0, room.turnEndsAt - now) - TIME_PRESSURE_PENALTY_MS);
          room.turnEndsAt = now + nextRem;
          if (room.turnTimer) clearTimeout(room.turnTimer);
          room.turnTimer = setTimeout(() => this.handleTurnTimeout(room), nextRem);
        } else {
          oppTeam.timePenaltyMs = TIME_PRESSURE_PENALTY_MS;
        }
      } else if (jokerType === 'swap_prompt') {
        if (room.prompts.length > 1) {
          const curIdx = (Math.max(1, room.currentRound) - 1) % room.prompts.length;
          const [oldPrompt] = room.prompts.splice(curIdx, 1);
          if (oldPrompt) room.prompts.push(oldPrompt);
        }
        room.turnsOnCurrentPrompt = 0;
        room.roundStage = 'NORMAL';
        room.usedWordsInRound = [];
        room.usedWordsLowerSet.clear();
        room.typingPreview = undefined;
        for (const p of room.players.values()) p.myAcceptedInPrompt = [];
        this.startTeamTurn(room, ownTeam.id);
        return undefined;
      } else if (jokerType === 'point_steal' || jokerType === 'robin_hood') {
        oppTeam.score = Math.max(0, oppTeam.score - stolenPts);
        oppTeam.depthMeters = oppTeam.score * 10;
        ownTeam.score += stolenPts;
        ownTeam.depthMeters = ownTeam.score * 10;
        const targetDepth = room.settings.targetDepthMeters;
        if (targetDepth > 0 && ownTeam.depthMeters >= targetDepth) {
          room.winningTeam = ownTeam.id;
          room.winnerId = player.id;
          this.finishMatch(room, 'depth_reached');
          return undefined;
        }
      } else if (jokerType === 'lucky_dip') {
        if (luckyRoll === 0) {
          ownTeam.score += LUCKY_DIP_TREASURE_POINTS;
          ownTeam.depthMeters = ownTeam.score * 10;
          const targetDepth = room.settings.targetDepthMeters;
          if (targetDepth > 0 && ownTeam.depthMeters >= targetDepth) {
            room.winningTeam = ownTeam.id;
            room.winnerId = player.id;
            this.finishMatch(room, 'depth_reached');
            return undefined;
          }
        } else if (luckyRoll === 1 && room.turnEndsAt) {
          const nextRem = Math.min(MAX_TURN_REMAINING_MS, Math.max(0, room.turnEndsAt - now) + LUCKY_DIP_EXTRA_TIME_MS);
          room.turnEndsAt = now + nextRem;
          room.turnDurationMs = Math.max(room.turnDurationMs ?? room.settings.turnDurationSec * 1000, nextRem);
          if (room.turnTimer) clearTimeout(room.turnTimer);
          room.turnTimer = setTimeout(() => this.handleTurnTimeout(room), nextRem);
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
        if (room.turnTimer) clearTimeout(room.turnTimer);
        room.turnTimer = setTimeout(() => this.handleTurnTimeout(room), nextRem);
      }
      this.broadcastRoomState(room);
      return undefined;
    }
    const isMyTurn = room.activePlayerId === player.id;
    let resolvedTarget: InternalPlayer | undefined;

    if (jokerType === 'skip_pass' && !isMyTurn) {
      return '„Weitergeben“ kannst du nur in deinem eigenen Zug einsetzen.';
    }
    if (jokerType === 'hot_potato' && !isMyTurn) {
      return '„Heiße Kartoffel“ kannst du nur in deinem eigenen Zug einsetzen.';
    }
    if (jokerType === 'swap_prompt' && !isMyTurn) {
      return '„Neue Frage“ kannst du nur in deinem eigenen Zug einsetzen.';
    }
    if (jokerType === 'swap_prompt' && room.prompts.length <= 1) {
      return 'Keine andere Frage zum Tauschen verfügbar.';
    }
    if (jokerType === 'extra_time' && (!isMyTurn || !room.turnEndsAt)) {
      return '„+5 Sek.“ kannst du nur in deinem eigenen Zug einsetzen.';
    }
    if (jokerType === 'safe_round' && this.isSafeThisRound(room, player)) {
      return 'Du bist für diese Frage schon sicher!';
    }
    if (jokerType === 'extra_life' && player.lives >= MAX_PLAYER_LIVES) {
      return `Du hast bereits das Maximum von ${MAX_PLAYER_LIVES} Leben.`;
    }
    if (jokerType === 'double_points' && player.doublePointsActive) {
      return '2× Tiefe ist für dein nächstes Wort schon aktiv!';
    }
    if (jokerType === 'boomerang' && !isMyTurn) {
      return '„Bumerang“ kannst du nur in deinem eigenen Zug einsetzen.';
    }
    if (jokerType === 'lucky_dip' && !isMyTurn) {
      return '„Wundertüte“ kannst du nur in deinem eigenen Zug einsetzen.';
    }
    if (jokerType === 'time_freeze' && (!isMyTurn || !room.turnEndsAt)) {
      return '„Eiszeit“ kannst du nur in deinem eigenen Zug einsetzen.';
    }
    if (
      jokerType === 'earthquake' &&
      !this.getAlivePlayers(room).some((p) => p.id !== player.id && p.score > 0)
    ) {
      return 'Niemand hat gerade Tiefe, die du erschüttern könntest.';
    }
    let boomerangTarget: InternalPlayer | undefined;
    if (jokerType === 'boomerang') {
      const prev = room.previousActivePlayerId
        ? room.players.get(room.previousActivePlayerId)
        : undefined;
      if (!prev || prev.id === player.id || prev.eliminated || prev.isSpectator || this.isSafeThisRound(room, prev)) {
        return 'Niemand zum Zurückwerfen verfügbar (vorherige Person ist nicht mehr im Zug).';
      }
      boomerangTarget = prev;
    }
    if (jokerType === 'reverse_order' && this.getEligiblePlayers(room).length < 3) {
      return 'Richtungswechsel lohnt sich erst ab 3 aktiven Spielern.';
    }
    if (jokerType === 'chaos_shuffle' && this.getEligiblePlayers(room).length < 3) {
      return 'Salatschleuder lohnt sich erst ab 3 aktiven Spielern.';
    }
    let robinLeader: InternalPlayer | undefined;
    if (jokerType === 'robin_hood') {
      const others = this.getAlivePlayers(room).filter((p) => p.id !== player.id && p.score > 0);
      others.sort((a, b) => b.score - a.score);
      if (others.length === 0 || others[0].score <= player.score) {
        return 'Du liegst schon ganz vorne – Robin Hood hat kein Ziel!';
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
      const activeRemaining = room.turnEndsAt ? Math.max(0, room.turnEndsAt - now) : 0;
      const basePool =
        jokerType === 'point_steal' || jokerType === 'joker_heist'
          ? this.getAlivePlayers(room)
          : this.getEligiblePlayers(room);
      const isCandidateValid = (c: InternalPlayer): string | null => {
        if (c.id === player.id || c.eliminated || c.isSpectator) {
          return 'Diese Person kann gerade nicht gewählt werden.';
        }
        if (
          jokerType !== 'point_steal' &&
          jokerType !== 'joker_heist' &&
          this.isSafeThisRound(room, c)
        ) {
          return `${c.name} ist diese Frage sicher.`;
        }
        if (jokerType === 'double_turn' && c.extraTurnsOwed >= 1) {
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
        if (jokerType === 'joker_heist' && c.jokers.length === 0) {
          return `${c.name} hat gerade keinen Joker.`;
        }
        if (jokerType === 'ink_cloud' && (c.inkedTurn === -1 || c.inkedTurn === room.turnNumber)) {
          return `${c.name} steckt bereits in einer Tintenwolke.`;
        }
        return null;
      };

      const eligibleOpponents = basePool.filter((c) => isCandidateValid(c) === null);
      if (targetPlayerId) {
        const candidate = room.players.get(targetPlayerId);
        if (!candidate) return 'Diese Person kann gerade nicht gewählt werden.';
        const errMsg = isCandidateValid(candidate);
        if (errMsg) return errMsg;
        resolvedTarget = candidate;
      } else if (eligibleOpponents.length === 1) {
        resolvedTarget = eligibleOpponents[0];
      } else if (eligibleOpponents.length === 0) {
        return 'Kein passendes Ziel verfügbar.';
      } else {
        return 'Bitte wähle eine Zielperson.';
      }
    }

    // Consume joker immediately to prevent double-activation
    player.jokers.splice(idx, 1);
    player.jokersUsedCount = (player.jokersUsedCount ?? 0) + 1;

    // Pre-compute receiver for skip_pass so they receive the quick popup
    let passReceiver: InternalPlayer | undefined;
    if (jokerType === 'skip_pass') {
      const nextId =
        room.roundStage === 'FINAL_CHECK'
          ? room.finalCheckPendingIds.find((id) => id !== player.id)
          : this.pickNextAlivePlayerId(room);
      if (nextId && nextId !== player.id) {
        passReceiver = room.players.get(nextId);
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
    if (jokerType === 'joker_heist' && resolvedTarget && resolvedTarget.jokers.length > 0) {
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
        if (room.turnTimer) {
          clearTimeout(room.turnTimer);
          room.turnTimer = undefined;
        }
        room.typingPreview = undefined;
        player.extraTurnsOwed = 0;
        this.advanceAfterTurnCompleted(room, player.id, true);
        return undefined;

      case 'hot_potato':
        if (room.turnTimer) {
          clearTimeout(room.turnTimer);
          room.turnTimer = undefined;
        }
        room.typingPreview = undefined;
        player.extraTurnsOwed = 0;
        if (room.roundStage === 'FINAL_CHECK') {
          const rest = room.finalCheckPendingIds.filter(
            (id) => id !== player.id && id !== resolvedTarget?.id
          );
          room.finalCheckPendingIds = resolvedTarget ? [resolvedTarget.id, ...rest] : rest;
        }
        this.startTurn(room, resolvedTarget?.id);
        return undefined;

      case 'safe_round':
        player.safeForPromptRound = room.currentRound;
        player.extraTurnsOwed = 0;
        room.finalCheckPendingIds = room.finalCheckPendingIds.filter((id) => id !== player.id);
        if (isMyTurn) {
          if (room.turnTimer) {
            clearTimeout(room.turnTimer);
            room.turnTimer = undefined;
          }
          room.typingPreview = undefined;
          this.advanceAfterTurnCompleted(room, player.id, true);
        } else {
          this.broadcastRoomState(room);
        }
        return undefined;

      case 'extra_life':
        player.lives = Math.min(MAX_PLAYER_LIVES, player.lives + 1);
        player.maxLives = Math.max(player.maxLives, player.lives);
        this.broadcastRoomState(room);
        return undefined;

      case 'double_turn':
        if (resolvedTarget) {
          resolvedTarget.extraTurnsOwed = 1;
        }
        this.broadcastRoomState(room);
        return undefined;

      case 'extra_time': {
        const currentRemaining = Math.max(0, (room.turnEndsAt ?? now) - now);
        const nextRemaining = Math.min(MAX_TURN_REMAINING_MS, currentRemaining + EXTRA_TIME_JOKER_MS);
        room.turnEndsAt = now + nextRemaining;
        room.turnDurationMs = Math.max(
          room.turnDurationMs ?? room.settings.turnDurationSec * 1000,
          nextRemaining
        );
        if (room.turnTimer) clearTimeout(room.turnTimer);
        room.turnTimer = setTimeout(() => {
          this.handleTurnTimeout(room);
        }, nextRemaining);
        this.broadcastRoomState(room);
        return undefined;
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
            if (room.turnTimer) clearTimeout(room.turnTimer);
            room.turnTimer = setTimeout(() => {
              this.handleTurnTimeout(room);
            }, nextRemaining);
          } else {
            resolvedTarget.timePenaltyMs = TIME_PRESSURE_PENALTY_MS;
          }
        }
        this.broadcastRoomState(room);
        return undefined;
      }

      case 'double_points':
        player.doublePointsActive = true;
        this.broadcastRoomState(room);
        return undefined;

      case 'swap_prompt': {
        if (room.turnTimer) {
          clearTimeout(room.turnTimer);
          room.turnTimer = undefined;
        }
        if (room.prompts.length > 1) {
          const curIdx = (Math.max(1, room.currentRound) - 1) % room.prompts.length;
          const [oldPrompt] = room.prompts.splice(curIdx, 1);
          if (oldPrompt) room.prompts.push(oldPrompt);
        }
        room.turnsOnCurrentPrompt = 0;
        room.roundStage = 'NORMAL';
        room.finalCheckPendingIds = [];
        room.usedWordsInRound = [];
        room.usedWordsLowerSet.clear();
        room.typingPreview = undefined;
        for (const p of room.players.values()) {
          p.myAcceptedInPrompt = [];
          if (p.safeForPromptRound === room.currentRound) {
            p.safeForPromptRound = undefined;
          }
        }
        this.startTurn(room, player.id);
        return undefined;
      }

      case 'reverse_order': {
        room.playerOrder.reverse();
        if (room.roundStage === 'FINAL_CHECK' && room.finalCheckPendingIds.length > 2) {
          const [head, ...rest] = room.finalCheckPendingIds;
          room.finalCheckPendingIds = [head, ...rest.reverse()];
        }
        this.broadcastRoomState(room);
        return undefined;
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
          this.finishMatch(room, 'depth_reached');
          return undefined;
        }
        this.broadcastRoomState(room);
        return undefined;
      }

      case 'boomerang': {
        if (room.turnTimer) {
          clearTimeout(room.turnTimer);
          room.turnTimer = undefined;
        }
        room.typingPreview = undefined;
        player.extraTurnsOwed = 0;
        if (room.roundStage === 'FINAL_CHECK' && boomerangTarget) {
          const rest = room.finalCheckPendingIds.filter(
            (id) => id !== player.id && id !== boomerangTarget.id
          );
          room.finalCheckPendingIds = [boomerangTarget.id, ...rest];
        }
        this.startTurn(room, boomerangTarget?.id);
        return undefined;
      }

      case 'ink_cloud': {
        if (resolvedTarget) {
          resolvedTarget.inkedTurn =
            resolvedTarget.id === room.activePlayerId ? room.turnNumber : -1;
        }
        this.broadcastRoomState(room);
        return undefined;
      }

      case 'chaos_shuffle': {
        shuffleArrayInPlace(room.playerOrder);
        if (room.roundStage === 'FINAL_CHECK' && room.finalCheckPendingIds.length > 2) {
          const [head, ...rest] = room.finalCheckPendingIds;
          room.finalCheckPendingIds = [head, ...shuffleArrayInPlace(rest)];
        }
        this.broadcastRoomState(room);
        return undefined;
      }

      case 'robin_hood': {
        if (robinLeader && stolenPoints > 0) {
          robinLeader.score = Math.max(0, robinLeader.score - stolenPoints);
          robinLeader.depthMeters = robinLeader.score * 10;
          const aliveOthers = this.getAlivePlayers(room)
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
            this.finishMatch(room, 'depth_reached');
            return undefined;
          }
        }
        this.broadcastRoomState(room);
        return undefined;
      }

      case 'lucky_dip': {
        if (luckyRoll === 0) {
          player.score += LUCKY_DIP_TREASURE_POINTS;
          player.depthMeters = player.score * 10;
          const targetDepth = room.settings.targetDepthMeters;
          if (targetDepth > 0 && player.depthMeters >= targetDepth) {
            room.winnerId = player.id;
            this.finishMatch(room, 'depth_reached');
            return undefined;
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
          if (room.turnTimer) clearTimeout(room.turnTimer);
          room.turnTimer = setTimeout(() => {
            this.handleTurnTimeout(room);
          }, nextRem);
        } else if (luckyRoll === 2) {
          player.score = Math.max(0, player.score - LUCKY_DIP_BOOT_PENALTY_POINTS);
          player.depthMeters = player.score * 10;
        }
        this.broadcastRoomState(room);
        return undefined;
      }

      case 'joker_heist':
        this.broadcastRoomState(room);
        return undefined;

      case 'earthquake': {
        for (const p of this.getAlivePlayers(room)) {
          if (p.id === player.id) continue;
          p.score = Math.max(0, p.score - EARTHQUAKE_POINTS);
          p.depthMeters = p.score * 10;
        }
        this.broadcastRoomState(room);
        return undefined;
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
          if (room.turnTimer) clearTimeout(room.turnTimer);
          room.turnTimer = setTimeout(() => {
            this.handleTurnTimeout(room);
          }, nextRem);
        }
        this.broadcastRoomState(room);
        return undefined;
      }
    }
  }

  private finishMatch(room: InternalRoom, reason?: MatchWinReason): void {
    if (room.phase === 'GAME_OVER') return;
    this.clearTimers(room);
    room.phase = 'GAME_OVER';
    room.turnEndsAt = undefined;
    room.turnDurationMs = undefined;
    room.countdownEndsAt = undefined;
    room.pausedRemainingMs = undefined;
    room.teamTimeoutEndsAt = undefined;
    room.teamTimeoutByTeam = undefined;
    room.typingPreview = undefined;
    room.activePlayerId = null;

    const participants = Array.from(room.players.values()).filter((p) => !p.isSpectator);
    if (room.settings.teamMode && room.teams) {
      if (!room.winningTeam) {
        const tA = room.teams.A;
        const tB = room.teams.B;
        if (tA.lives <= 0 && tB.lives > 0) room.winningTeam = 'B';
        else if (tB.lives <= 0 && tA.lives > 0) room.winningTeam = 'A';
        else if (tA.score !== tB.score) room.winningTeam = tA.score > tB.score ? 'A' : 'B';
        else room.winningTeam = tA.lives >= tB.lives ? 'A' : 'B';
      }
      const aliveTeams = this.getAliveTeamIds(room);
      room.winReason =
        reason ?? room.winReason ?? (aliveTeams.length <= 1 ? 'last_standing' : 'rounds_finished');
      if (!room.winnerId && room.winningTeam) {
        const winMembers = this.getTeamMembers(room, room.winningTeam).sort((a, b) => b.score - a.score);
        room.winnerId = winMembers[0]?.id;
      }
      room.activeTeam = null;
    } else {
      const alive = this.getAlivePlayers(room);
      room.winReason =
        reason ??
        room.winReason ??
        (participants.length >= 2 && alive.length <= 1 ? 'last_standing' : 'rounds_finished');
    }

    const sorted = sortPlayersForRanking(
      participants.length > 0 ? participants : Array.from(room.players.values()),
      room.winnerId
    );
    const winner = sorted[0];
    if (winner && !room.winnerId) {
      room.winnerId = winner.id;
    }

    const isTeam = Boolean(room.settings.teamMode && room.winningTeam);
    if (sorted.length > 0 && room.turnNumber > 0) {
      void recordMatchCompletionAsync({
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
      }).catch(() => {});
      void recordAccountMatchOutcome({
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
      }).catch(() => {});
    }

    this.broadcastRoomState(room);
  }

  private resetToLobby(room: InternalRoom): void {
    this.clearTimers(room);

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
    room.usedWordsLowerSet.clear();
    room.lastTurnEvent = undefined;
    room.typingPreview = undefined;
    room.winnerId = undefined;
    room.winReason = undefined;
    room.turnEndsAt = undefined;
    room.turnDurationMs = undefined;
    room.countdownEndsAt = undefined;
    room.pausedRemainingMs = undefined;

    for (const p of room.players.values()) {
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
      p.isReady = p.isHost;
    }

    this.broadcastRoomState(room);
  }

  private buildRoomStateForPlayer(room: InternalRoom, playerId: string): RoomStatePayload {
    const orderedPlayers = room.playerOrder
      .map((pid) => room.players.get(pid))
      .filter((p): p is InternalPlayer => Boolean(p));

    const publicPlayers: PlayerInfo[] = orderedPlayers.map((p) => ({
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
      streak: p.streak,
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
      jokerCount: p.jokers.length,
      isSafeThisRound: this.isSafeThisRound(room, p),
      extraTurnsOwed: p.extraTurnsOwed,
      doublePointsActive: p.doublePointsActive,
      timePenaltyMs: p.timePenaltyMs ?? 0,
    }));

    const promptDef =
      room.currentRound >= 1 && room.prompts.length > 0
        ? room.prompts[(room.currentRound - 1) % room.prompts.length]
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

    const sortedForWinner = sortPlayersForRanking(
      publicPlayers.map((p) => ({
        ...p,
        isSpectator: Boolean(room.players.get(p.id)?.isSpectator),
      })),
      room.winnerId
    );
    const gameWinner =
      room.phase === 'GAME_OVER' && sortedForWinner.length > 0
        ? publicPlayers.find((p) => p.id === sortedForWinner[0].id)
        : undefined;

    const me = room.players.get(playerId);
    const typingValid =
      room.phase === 'PLAYING' &&
      room.typingPreview &&
      room.typingPreview.turnNumber === room.turnNumber &&
      (room.settings.teamMode
        ? Boolean(
            room.activeTeam &&
              room.players.get(room.typingPreview.playerId)?.team === room.activeTeam
          )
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
      roundStage: room.roundStage,
      finalCheckPendingIds: room.finalCheckPendingIds,
      settings: room.settings,
      players: publicPlayers,
      myPlayerId: playerId,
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
      myJokers: me?.jokers ?? [],
      gameWinner,
      winReason: room.phase === 'GAME_OVER' ? room.winReason : undefined,
      serverTime: Date.now(),
      stateVersion: room.version || 1,
    };
  }

  private broadcastRoomState(room: InternalRoom): void {
    this.persistRoomSnapshot(room);
    for (const player of room.players.values()) {
      if (!player.ws) continue;
      this.send(player.ws, {
        type: 'room_state',
        state: this.buildRoomStateForPlayer(room, player.id),
      });
    }
  }

  private broadcastEvent(
    room: InternalRoom,
    message: string,
    kind: 'info' | 'success' | 'warning' | 'error'
  ): void {
    for (const p of room.players.values()) {
      if (p.ws) {
        this.send(p.ws, { type: 'player_event', message, kind });
      }
    }
  }

  private send(ws: WebSocket | undefined, msg: ServerToClientMessage): void {
    if (!ws || ws.readyState !== 1) return;
    ws.send(JSON.stringify(msg));
  }

  private sanitizeName(raw: string): string {
    return raw.replace(/[\r\n\t<>]/g, '').trim().slice(0, 22);
  }

  private mergeSettings(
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
}

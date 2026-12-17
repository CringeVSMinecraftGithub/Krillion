import { customAlphabet } from 'nanoid';
import type { WebSocket } from 'ws';
import type {
  AvatarId,
  ClientToServerMessage,
  JokerType,
  MatchWinReason,
  MyRoundSubmission,
  PlayerInfo,
  PlayerJoker,
  PublicRoomListing,
  RarityTier,
  RoomPhase,
  RoomSettings,
  RoomStatePayload,
  RoundStage,
  ServerToClientMessage,
  TurnEventNotice,
  TurnWordEntry,
  TypingPreviewState,
  WordValidationResult,
} from '../src/shared/types.ts';
import {
  AVATAR_IDS,
  DEFAULT_ROOM_SETTINGS,
  PLAYER_COLORS,
} from '../src/shared/types.ts';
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
  EXTRA_TIME_JOKER_MS,
  MAX_PLAYER_LIVES,
  MAX_TURN_REMAINING_MS,
  MIN_PLAYER_LIVES,
  MIN_TURN_AFTER_PENALTY_MS,
  POINT_STEAL_POINTS,
  TIME_PRESSURE_PENALTY_MS,
  describeJokerUsage,
  formatNotReadyError,
  getUnreadyLobbyPlayers,
  maybeAwardJokerOnAcceptedWord,
  maybeAwardJokerOnLifeLost,
  normalizeTargetDepthMeters,
  sanitizeTypingText,
  sortPlayersForRanking,
} from './gameRules.ts';

const generateRoomCode = customAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 6);

const VALID_COLORS = new Set<string>(PLAYER_COLORS);
const VALID_AVATARS = new Set<string>(AVATAR_IDS);

function pickValidColor(raw: unknown): string | undefined {
  return typeof raw === 'string' && VALID_COLORS.has(raw) ? raw : undefined;
}

function pickValidAvatar(raw: unknown): AvatarId | undefined {
  return typeof raw === 'string' && VALID_AVATARS.has(raw) ? (raw as AvatarId) : undefined;
}

interface InternalPlayer {
  id: string;
  name: string;
  color: string;
  avatar?: AvatarId;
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
          avatar: pickValidAvatar(p.avatar),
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

      this.rooms.set(code, room);

      // Re-arm active timers if restored mid-countdown or mid-turn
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
        if (this.applyProfileUpdate(player, msg.name, msg.color, msg.avatar)) {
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

      case 'resume_game':
        if (!player.isHost) return;
        this.resumeMatch(room);
        break;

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
    profile?: { color?: unknown; avatar?: unknown }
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
    profile?: { color?: unknown; avatar?: unknown }
  ): Promise<{ state?: RoomStatePayload; error?: string }> {
    const code = rawCode.trim().toUpperCase();
    const room = await this.ensureRoomLoaded(code);
    if (!room) {
      return { error: `Raum „${code}“ nicht gefunden.` };
    }
    const existing = room.players.get(playerToken);
    if (existing) {
      if (existing.disconnectTimer) {
        clearTimeout(existing.disconnectTimer);
        existing.disconnectTimer = undefined;
      }
      existing.connected = true;
      const cleanName = this.sanitizeName(rawName);
      if (cleanName) existing.name = cleanName;
      const validColor = pickValidColor(profile?.color);
      if (validColor) existing.color = validColor;
      const validAvatar = pickValidAvatar(profile?.avatar);
      if (validAvatar) existing.avatar = validAvatar;
      this.advanceRoomClock(room);
      this.broadcastRoomState(room);
      return { state: this.buildRoomStateForPlayer(room, existing.id) };
    }

    if (room.players.size >= room.settings.maxPlayers) {
      return { error: 'Raum ist voll.' };
    }

    const player = this.addNewPlayerToRoom(room, rawName, playerToken, undefined, profile);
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
        if (
          this.applyProfileUpdate(
            player,
            params.action.name,
            params.action.color,
            params.action.avatar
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

      case 'resume_game':
        if (player.isHost) this.resumeMatch(room);
        return { state: this.buildRoomStateForPlayer(room, player.id) };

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
    profile?: { color?: unknown; avatar?: unknown }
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
    profile?: { color?: unknown; avatar?: unknown }
  ): Promise<{ room: InternalRoom; playerId: string }> {
    let code = generateRoomCode();
    while (this.rooms.has(code) || (await loadRoomStateJson(code))) {
      code = generateRoomCode();
    }

    const settings = this.mergeSettings(DEFAULT_ROOM_SETTINGS, partialSettings ?? {});
    const playerId = playerToken || generateRoomCode();

    const player: InternalPlayer = {
      id: playerId,
      name: this.sanitizeName(rawName) || 'Spieler 1',
      color: pickValidColor(profile?.color) ?? PLAYER_COLORS[0],
      avatar: pickValidAvatar(profile?.avatar) ?? AVATAR_IDS[0],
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
    profile?: { color?: unknown; avatar?: unknown }
  ): InternalPlayer {
    const usedColors = new Set(Array.from(room.players.values()).map((p) => p.color));
    const availableColor =
      pickValidColor(profile?.color) ??
      PLAYER_COLORS.find((c) => !usedColors.has(c)) ??
      PLAYER_COLORS[room.players.size % PLAYER_COLORS.length];
    const usedAvatars = new Set(
      Array.from(room.players.values())
        .map((p) => p.avatar)
        .filter((a): a is AvatarId => Boolean(a))
    );
    const availableAvatar =
      pickValidAvatar(profile?.avatar) ??
      AVATAR_IDS.find((a) => !usedAvatars.has(a)) ??
      AVATAR_IDS[room.players.size % AVATAR_IDS.length];

    const playerId = playerToken || generateRoomCode();
    const playerName = this.sanitizeName(rawName) || `Spieler ${room.players.size + 1}`;
    const isMidGame = room.phase !== 'LOBBY';

    const player: InternalPlayer = {
      id: playerId,
      name: playerName,
      color: availableColor,
      avatar: availableAvatar,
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
    profile?: { color?: unknown; avatar?: unknown }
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
      const validColor = pickValidColor(profile?.color);
      if (validColor) existing.color = validColor;
      const validAvatar = pickValidAvatar(profile?.avatar);
      if (validAvatar) existing.avatar = validAvatar;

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

    const player = this.addNewPlayerToRoom(room, rawName, playerToken, ws, profile);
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
  }

  private startMatch(room: InternalRoom): string | undefined {
    if (room.phase !== 'LOBBY') {
      return 'Das Spiel läuft bereits.';
    }
    const unready = getUnreadyLobbyPlayers(room.players.values());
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
    }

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

  private startTurn(room: InternalRoom, forcedNextId?: string): void {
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

    room.activePlayerId = nextPlayerId;
    room.turnNumber += 1;
    room.phase = 'PLAYING';
    room.typingPreview = undefined;
    const nextPlayer = room.players.get(nextPlayerId);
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
    if (room.phase !== 'PLAYING' || !room.activePlayerId) return;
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

    const active = room.players.get(room.activePlayerId);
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
    room.phase = 'PAUSED';
    this.broadcastEvent(room, 'Spiel pausiert.', 'warning');
    this.broadcastRoomState(room);
  }

  private resumeMatch(room: InternalRoom): void {
    if (room.phase !== 'PAUSED' || !room.pausedRemainingMs) return;
    const remaining = room.pausedRemainingMs;
    room.pausedRemainingMs = undefined;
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

    if (room.activePlayerId !== player.id) {
      const fb: WordValidationResult = {
        accepted: false,
        word: rawWord,
        normalizedWord: rawWord,
        rarityTier: 'ungueltig',
        points: 0,
        depthMeters: 0,
        reason: 'Warte kurz – du bist gerade nicht am Zug!',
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
      room.activePlayerId !== player.id ||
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

    const wasDoubled = Boolean(player.doublePointsActive);
    if (wasDoubled) {
      player.doublePointsActive = false;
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
      lives: player.lives,
      participantCount: this.getParticipantCount(room),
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

    // Instant victory when reaching configured maximum depth!
    const targetDepth = room.settings.targetDepthMeters;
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

    // Double-turn joker forces this player to answer a second time in a row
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
    if (room.phase !== 'PLAYING' || room.activePlayerId !== player.id) return;
    const text = sanitizeTypingText(rawText);
    const prev = room.typingPreview;
    if (prev && prev.playerId === player.id && prev.turnNumber === room.turnNumber && prev.text === text) {
      return;
    }
    const preview: TypingPreviewState = {
      playerId: player.id,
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
    rawAvatar: unknown
  ): boolean {
    let changed = false;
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
    const validAvatar = pickValidAvatar(rawAvatar);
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
    const isMyTurn = room.activePlayerId === player.id;
    const now = Date.now();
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
    if (jokerType === 'reverse_order' && this.getEligiblePlayers(room).length < 3) {
      return 'Richtungswechsel lohnt sich erst ab 3 aktiven Spielern.';
    }

    if (
      jokerType === 'double_turn' ||
      jokerType === 'hot_potato' ||
      jokerType === 'time_pressure' ||
      jokerType === 'point_steal'
    ) {
      const activeRemaining = room.turnEndsAt ? Math.max(0, room.turnEndsAt - now) : 0;
      const basePool =
        jokerType === 'point_steal' ? this.getAlivePlayers(room) : this.getEligiblePlayers(room);
      const isCandidateValid = (c: InternalPlayer): string | null => {
        if (c.id === player.id || c.eliminated || c.isSpectator) {
          return 'Diese Person kann gerade nicht gewählt werden.';
        }
        if (jokerType !== 'point_steal' && this.isSafeThisRound(room, c)) {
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
        : 0;
    const stolenMeters = stolenPoints * 10;

    const eventTarget = resolvedTarget ?? passReceiver;
    const message = describeJokerUsage(player.name, jokerType, eventTarget?.name, {
      stolenMeters,
      appliedImmediately,
    });
    room.lastTurnEvent = {
      id: room.eventCounter++,
      type: 'joker_used',
      playerId: player.id,
      playerName: player.name,
      jokerType,
      targetPlayerId: eventTarget?.id,
      targetPlayerName: eventTarget?.name,
      stolenMeters: stolenMeters > 0 ? stolenMeters : undefined,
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
    room.typingPreview = undefined;
    room.activePlayerId = null;

    const participants = Array.from(room.players.values()).filter((p) => !p.isSpectator);
    const alive = this.getAlivePlayers(room);
    room.winReason =
      reason ??
      room.winReason ??
      (participants.length >= 2 && alive.length <= 1 ? 'last_standing' : 'rounds_finished');

    const sorted = sortPlayersForRanking(
      participants.length > 0 ? participants : Array.from(room.players.values()),
      room.winnerId
    );
    const winner = sorted[0];
    if (winner && !room.winnerId) {
      room.winnerId = winner.id;
    }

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
          isWinner: p.id === winner?.id,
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
      p.lastWord = undefined;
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

    return {
      code: room.code,
      phase: room.phase,
      roundStage: room.roundStage,
      finalCheckPendingIds: room.finalCheckPendingIds,
      settings: room.settings,
      players: publicPlayers,
      myPlayerId: playerId,
      activePlayerId: room.activePlayerId,
      turnNumber: room.turnNumber,
      turnsOnCurrentPrompt: room.turnsOnCurrentPrompt,
      currentRound: room.currentRound,
      countdownEndsAt: room.countdownEndsAt,
      roundEndsAt: room.turnEndsAt,
      turnEndsAt: room.turnEndsAt,
      turnDurationMs: room.turnDurationMs ?? room.settings.turnDurationSec * 1000,
      pausedRemainingMs: room.pausedRemainingMs,
      currentPrompt,
      usedWordsInRound: room.usedWordsInRound.slice(-40),
      lastTurnEvent: room.lastTurnEvent,
      typingPreview:
        room.phase === 'PLAYING' &&
        room.typingPreview &&
        room.typingPreview.turnNumber === room.turnNumber &&
        room.typingPreview.playerId === room.activePlayerId
          ? room.typingPreview
          : undefined,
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

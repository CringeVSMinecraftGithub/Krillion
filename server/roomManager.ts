import { customAlphabet } from 'nanoid';
import type { WebSocket } from 'ws';
import type {
  ClientToServerMessage,
  MyRoundSubmission,
  PlayerInfo,
  PublicRoomListing,
  RarityTier,
  RoomPhase,
  RoomSettings,
  RoomStatePayload,
  ServerToClientMessage,
  TurnEventNotice,
  TurnWordEntry,
} from '../src/shared/types.ts';
import { DEFAULT_ROOM_SETTINGS } from '../src/shared/types.ts';
import { recordMatchCompletionAsync, recordWordAttemptStatAsync } from './storage.ts';
import {
  getCategoryLabel,
  getTierFromPoints,
  selectPromptsForMatch,
  validateWordForPrompt,
  type PromptDefinition,
} from './promptBank.ts';

const generateRoomCode = customAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 6);

const PLAYER_COLORS = [
  '#00F5D4', // Neon Cyan/Teal
  '#FF2A85', // Neon Magenta
  '#FFB703', // Neon Amber
  '#38BDF8', // Electric Sky
  '#A78BFA', // Neon Violet
  '#34D399', // Neon Emerald
  '#FB7185', // Coral Pink
  '#60A5FA', // Cobalt Blue
  '#FACC15', // Electric Yellow
  '#E879F9', // Orchid
  '#4ADE80', // Lime
  '#F97316', // Bright Orange
];

interface InternalPlayer {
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
  roundStatus: 'wartend' | 'aktiv' | 'fertig' | 'ausgeschieden';
  wrongAttemptsThisRound: number;
  correctWordsTotal: number;
  krillionCount: number;
  lastWord?: { word: string; points: number; tier: RarityTier };
  bestSingleWord?: { word: string; points: number; tier: RarityTier };
  myAcceptedInPrompt: MyRoundSubmission[];
  lastSubmitAt: number;
  disconnectTimer?: NodeJS.Timeout;
  ws?: WebSocket;
}

interface InternalRoom {
  code: string;
  phase: RoomPhase;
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
  eventCounter: number;
  countdownEndsAt?: number;
  turnEndsAt?: number;
  pausedRemainingMs?: number;
  turnTimer?: NodeJS.Timeout;
  countdownTimer?: NodeJS.Timeout;
  cleanupTimer?: NodeJS.Timeout;
}

export class RoomManager {
  private rooms: Map<string, InternalRoom> = new Map();
  private socketToPlayer: Map<WebSocket, { roomCode: string; playerId: string }> = new Map();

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
      this.createRoom(ws, msg.playerName, msg.playerToken, msg.settings);
      return;
    }

    if (msg.type === 'join_room') {
      this.joinRoom(ws, msg.roomCode, msg.playerName, msg.playerToken);
      return;
    }

    const session = this.socketToPlayer.get(ws);
    if (!session) {
      this.send(ws, { type: 'error', message: 'Du bist in keinem Spielraum.' });
      return;
    }

    const room = this.rooms.get(session.roomCode);
    if (!room) {
      this.socketToPlayer.delete(ws);
      this.send(ws, { type: 'error', message: 'Raum existiert nicht mehr.' });
      return;
    }

    const player = room.players.get(session.playerId);
    if (!player) return;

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

      case 'toggle_ready':
        if (room.phase === 'LOBBY') {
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

      case 'start_game':
        if (!player.isHost) {
          this.send(ws, { type: 'error', message: 'Nur der Host kann starten.' });
          return;
        }
        this.startMatch(room);
        break;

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
          this.advancePrompt(room);
          this.startTurn(room);
        }
        break;

      case 'end_game':
        if (!player.isHost) return;
        this.finishMatch(room);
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
    }
  }

  private createRoom(
    ws: WebSocket,
    rawName: string,
    playerToken: string,
    partialSettings?: Partial<RoomSettings>
  ): void {
    const prev = this.socketToPlayer.get(ws);
    if (prev) {
      const prevRoom = this.rooms.get(prev.roomCode);
      if (prevRoom) this.removePlayerFromRoom(prevRoom, prev.playerId, true);
    }

    let code = generateRoomCode();
    while (this.rooms.has(code)) {
      code = generateRoomCode();
    }

    const settings = this.mergeSettings(DEFAULT_ROOM_SETTINGS, partialSettings ?? {});
    const playerId = playerToken || generateRoomCode();

    const player: InternalPlayer = {
      id: playerId,
      name: this.sanitizeName(rawName) || 'Spieler 1',
      color: PLAYER_COLORS[0],
      isHost: true,
      connected: true,
      isReady: true,
      lives: settings.startingLives,
      maxLives: settings.startingLives,
      eliminated: false,
      score: 0,
      depthMeters: 0,
      roundStatus: 'wartend',
      wrongAttemptsThisRound: 0,
      correctWordsTotal: 0,
      krillionCount: 0,
      myAcceptedInPrompt: [],
      lastSubmitAt: 0,
      ws,
    };

    const room: InternalRoom = {
      code,
      phase: 'LOBBY',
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
    };

    this.rooms.set(code, room);
    this.socketToPlayer.set(ws, { roomCode: code, playerId });
    this.broadcastRoomState(room);
  }

  private joinRoom(
    ws: WebSocket,
    rawCode: string,
    rawName: string,
    playerToken: string
  ): void {
    const code = rawCode.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      this.send(ws, { type: 'error', message: `Raum „${code}“ nicht gefunden.` });
      return;
    }

    const existing = room.players.get(playerToken);
    if (existing) {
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

      this.socketToPlayer.set(ws, { roomCode: code, playerId: existing.id });
      this.broadcastEvent(room, `${existing.name} ist zurück.`, 'info');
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

    const usedColors = new Set(Array.from(room.players.values()).map((p) => p.color));
    const availableColor =
      PLAYER_COLORS.find((c) => !usedColors.has(c)) ??
      PLAYER_COLORS[room.players.size % PLAYER_COLORS.length];

    const playerId = playerToken || generateRoomCode();
    const playerName =
      this.sanitizeName(rawName) || `Spieler ${room.players.size + 1}`;

    const isMidGame = room.phase !== 'LOBBY';
    const player: InternalPlayer = {
      id: playerId,
      name: playerName,
      color: availableColor,
      isHost: room.players.size === 0,
      connected: true,
      isReady: false,
      lives: room.settings.startingLives,
      maxLives: room.settings.startingLives,
      eliminated: isMidGame,
      score: 0,
      depthMeters: 0,
      roundStatus: isMidGame ? 'ausgeschieden' : 'wartend',
      wrongAttemptsThisRound: 0,
      correctWordsTotal: 0,
      krillionCount: 0,
      myAcceptedInPrompt: [],
      lastSubmitAt: 0,
      ws,
    };

    room.players.set(playerId, player);
    room.playerOrder.push(playerId);
    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer);
      room.cleanupTimer = undefined;
    }
    this.socketToPlayer.set(ws, { roomCode: code, playerId });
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

    player.connected = false;
    player.ws = undefined;
    this.broadcastRoomState(room);

    player.disconnectTimer = setTimeout(() => {
      this.removePlayerFromRoom(room, player.id, false);
    }, 45_000);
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

    if (room.players.size === 0) {
      this.clearTimers(room);
      room.cleanupTimer = setTimeout(() => {
        if (room.players.size === 0) {
          this.rooms.delete(room.code);
        }
      }, 30_000);
      return;
    }

    if (wasHost) {
      const nextHost =
        Array.from(room.players.values()).find((p) => p.connected) ??
        Array.from(room.players.values())[0];
      if (nextHost) {
        nextHost.isHost = true;
        this.broadcastEvent(room, `${nextHost.name} ist jetzt Host.`, 'info');
      }
    }

    this.broadcastEvent(room, `${player.name} hat den Raum verlassen.`, 'info');

    if (wasActiveTurn) {
      const alive = this.getAlivePlayers(room);
      if (room.players.size >= 2 && alive.length <= 1) {
        this.finishMatch(room);
        return;
      }
      this.startTurn(room);
      return;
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

  private startMatch(room: InternalRoom): void {
    this.clearTimers(room);

    // Prepare enough prompts for long matches
    const promptSettings = {
      ...room.settings,
      totalRounds: Math.max(room.settings.totalRounds, 24),
    };
    room.prompts = selectPromptsForMatch(promptSettings);
    room.currentRound = 1;
    room.turnNumber = 0;
    room.turnsOnCurrentPrompt = 0;
    room.usedWordsInRound = [];
    room.usedWordsLowerSet.clear();
    room.lastTurnEvent = undefined;
    room.activePlayerId = null;

    for (const p of room.players.values()) {
      p.lives = room.settings.startingLives;
      p.maxLives = room.settings.startingLives;
      p.eliminated = false;
      p.score = 0;
      p.depthMeters = 0;
      p.roundStatus = 'wartend';
      p.wrongAttemptsThisRound = 0;
      p.correctWordsTotal = 0;
      p.krillionCount = 0;
      p.lastWord = undefined;
      p.bestSingleWord = undefined;
      p.myAcceptedInPrompt = [];
    }

    room.phase = 'COUNTDOWN';
    room.countdownEndsAt = Date.now() + 2500;
    room.turnEndsAt = undefined;
    room.pausedRemainingMs = undefined;
    this.broadcastRoomState(room);

    room.countdownTimer = setTimeout(() => {
      if (room.phase !== 'COUNTDOWN') return;
      room.phase = 'PLAYING';
      room.countdownEndsAt = undefined;
      this.startTurn(room);
    }, 2500);
  }

  private getAlivePlayers(room: InternalRoom): InternalPlayer[] {
    const alive: InternalPlayer[] = [];
    for (const pid of room.playerOrder) {
      const p = room.players.get(pid);
      if (p && !p.eliminated) {
        alive.push(p);
      }
    }
    return alive;
  }

  private pickNextAlivePlayerId(room: InternalRoom): string | null {
    const alive = this.getAlivePlayers(room);
    if (alive.length === 0) return null;

    if (!room.activePlayerId) {
      return alive[0].id;
    }

    const currentIdx = room.playerOrder.indexOf(room.activePlayerId);
    const total = room.playerOrder.length;
    for (let offset = 1; offset <= total; offset++) {
      const candidateId = room.playerOrder[(currentIdx + offset) % total];
      const candidate = room.players.get(candidateId);
      if (candidate && !candidate.eliminated) {
        return candidate.id;
      }
    }
    return alive[0].id;
  }

  private startTurn(room: InternalRoom): void {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = undefined;
    }

    const alive = this.getAlivePlayers(room);
    if (alive.length === 0 || (room.players.size >= 2 && alive.length <= 1)) {
      this.finishMatch(room);
      return;
    }

    const nextPlayerId = this.pickNextAlivePlayerId(room);
    if (!nextPlayerId) {
      this.finishMatch(room);
      return;
    }

    room.activePlayerId = nextPlayerId;
    room.turnNumber += 1;
    room.phase = 'PLAYING';
    const turnMs = room.settings.turnDurationSec * 1000;
    room.turnEndsAt = Date.now() + turnMs;
    room.pausedRemainingMs = undefined;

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
    const active = room.players.get(room.activePlayerId);
    if (!active) {
      this.startTurn(room);
      return;
    }

    active.lives = Math.max(0, active.lives - 1);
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

    this.broadcastEvent(
      room,
      isOut
        ? `${active.name} hat kein Leben mehr und ist ausgeschieden!`
        : `${active.name} verliert 1 Leben!`,
      isOut ? 'error' : 'warning'
    );

    const alive = this.getAlivePlayers(room);
    if ((room.players.size >= 2 && alive.length <= 1) || alive.length === 0) {
      this.finishMatch(room);
      return;
    }

    // Move to a fresh prompt whenever someone loses a life so no one gets stuck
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
    rawWord: string
  ): Promise<void> {
    if (room.phase !== 'PLAYING') return;

    if (room.activePlayerId !== player.id) {
      this.send(player.ws, {
        type: 'word_feedback',
        result: {
          accepted: false,
          word: rawWord,
          normalizedWord: rawWord,
          rarityTier: 'ungueltig',
          points: 0,
          depthMeters: 0,
          reason: 'Warte kurz – du bist gerade nicht am Zug!',
        },
      });
      return;
    }

    const now = Date.now();
    if (now - player.lastSubmitAt < 180) return;
    player.lastSubmitAt = now;

    const clean = rawWord.trim();
    if (!clean) return;

    // Prevent repeating any word already accepted in this prompt
    const lower = clean.toLowerCase();
    if (room.usedWordsLowerSet.has(lower)) {
      player.wrongAttemptsThisRound += 1;
      this.send(player.ws, {
        type: 'word_feedback',
        result: {
          accepted: false,
          word: clean,
          normalizedWord: clean,
          rarityTier: 'ungueltig',
          points: 0,
          depthMeters: 0,
          reason: `„${clean}“ wurde in dieser Runde schon genannt – nimm ein anderes!`,
        },
      });
      return;
    }

    const prompt = room.prompts[(room.currentRound - 1) % room.prompts.length];
    if (!prompt) return;

    const result = await validateWordForPrompt(clean, prompt, room.settings);

    await recordWordAttemptStatAsync(
      player.id,
      player.name,
      result.accepted,
      result.normalizedWord,
      result.points,
      result.rarityTier === 'krillion'
    );

    if (!result.accepted) {
      // Wrong answer: player stays active and can keep typing until time runs out!
      player.wrongAttemptsThisRound += 1;
      this.send(player.ws, { type: 'word_feedback', result });
      return;
    }

    // Accepted! Clear timer immediately and pass turn to next player!
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = undefined;
    }

    // Re-check phase in case timer expired during async check
    if (room.phase !== 'PLAYING' || room.activePlayerId !== player.id) {
      return;
    }

    room.usedWordsLowerSet.add(result.normalizedWord.toLowerCase());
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
    player.correctWordsTotal += 1;
    if (result.rarityTier === 'krillion') {
      player.krillionCount += 1;
    }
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
    };

    this.send(player.ws, { type: 'word_feedback', result });

    // Switch prompt every turnsPerPrompt valid answers so prompts stay fresh
    if (room.turnsOnCurrentPrompt >= room.settings.turnsPerPrompt) {
      const hasMore = this.advancePrompt(room);
      if (!hasMore) {
        this.finishMatch(room);
        return;
      }
    }

    this.startTurn(room);
  }

  private finishMatch(room: InternalRoom): void {
    this.clearTimers(room);
    room.phase = 'GAME_OVER';
    room.turnEndsAt = undefined;
    room.countdownEndsAt = undefined;
    room.pausedRemainingMs = undefined;
    room.activePlayerId = null;

    // Sort by alive first, then highest score
    const sorted = Array.from(room.players.values()).sort((a, b) => {
      if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
      return b.score - a.score;
    });

    const winner = sorted[0];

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
      });
    }

    this.broadcastRoomState(room);
  }

  private resetToLobby(room: InternalRoom): void {
    this.clearTimers(room);

    room.phase = 'LOBBY';
    room.currentRound = 0;
    room.turnNumber = 0;
    room.turnsOnCurrentPrompt = 0;
    room.activePlayerId = null;
    room.usedWordsInRound = [];
    room.usedWordsLowerSet.clear();
    room.lastTurnEvent = undefined;
    room.turnEndsAt = undefined;
    room.countdownEndsAt = undefined;
    room.pausedRemainingMs = undefined;

    for (const p of room.players.values()) {
      p.lives = room.settings.startingLives;
      p.maxLives = room.settings.startingLives;
      p.eliminated = false;
      p.score = 0;
      p.depthMeters = 0;
      p.roundStatus = 'wartend';
      p.wrongAttemptsThisRound = 0;
      p.lastWord = undefined;
      p.myAcceptedInPrompt = [];
      p.isReady = p.isHost;
    }

    this.broadcastRoomState(room);
  }

  private broadcastRoomState(room: InternalRoom): void {
    const orderedPlayers = room.playerOrder
      .map((pid) => room.players.get(pid))
      .filter((p): p is InternalPlayer => Boolean(p));

    const publicPlayers: PlayerInfo[] = orderedPlayers.map((p) => ({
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
      roundStatus: p.roundStatus,
      acceptedCountThisRound: p.myAcceptedInPrompt.length,
      wrongAttemptsThisRound: p.wrongAttemptsThisRound,
      correctWordsTotal: p.correctWordsTotal,
      krillionCount: p.krillionCount,
      lastWord: p.lastWord,
      bestSingleWord: p.bestSingleWord,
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

    const sortedForWinner = [...publicPlayers].sort((a, b) => {
      if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
      return b.score - a.score;
    });
    const gameWinner =
      room.phase === 'GAME_OVER' && sortedForWinner.length > 0
        ? sortedForWinner[0]
        : undefined;

    for (const player of room.players.values()) {
      if (!player.ws) continue;

      const state: RoomStatePayload = {
        code: room.code,
        phase: room.phase,
        settings: room.settings,
        players: publicPlayers,
        myPlayerId: player.id,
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
        myAcceptedAnswers: player.myAcceptedInPrompt,
        gameWinner,
        serverTime: Date.now(),
      };

      this.send(player.ws, { type: 'room_state', state });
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
}

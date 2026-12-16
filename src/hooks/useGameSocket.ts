import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AVATAR_IDS,
  PLAYER_COLORS,
  type AvatarId,
  type ClientToServerMessage,
  type ReactionEvent,
  type RoomSettings,
  type RoomStatePayload,
  type ServerToClientMessage,
  type TypingPreviewState,
  type WordValidationResult,
} from '../shared/types.ts';
import { apiUrl, getExternalServerUrl } from '../utils/api.ts';
import { soundFX } from '../utils/sound.ts';

const REQUIRED_EXPIRED_CONFIRMATIONS = 4;

async function safeJson<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function getOrCreatePlayerToken(): string {
  if (typeof window === 'undefined') return 'ssr_token';
  const key = 'krilltiefe_player_token';
  let token = window.localStorage.getItem(key);
  if (!token) {
    token =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `kt_${Math.random().toString(36).slice(2, 12)}_${Date.now()}`;
    window.localStorage.setItem(key, token);
  }
  return token;
}

function getInitialPlayerName(): string {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem('krilltiefe_player_name') || '';
}

function getInitialPlayerColor(): string {
  if (typeof window === 'undefined') return '';
  const saved = window.localStorage.getItem('krilltiefe_player_color') || '';
  return (PLAYER_COLORS as readonly string[]).includes(saved) ? saved : '';
}

function getInitialPlayerAvatar(): AvatarId | '' {
  if (typeof window === 'undefined') return '';
  const saved = window.localStorage.getItem('krilltiefe_player_avatar') || '';
  return (AVATAR_IDS as readonly string[]).includes(saved) ? (saved as AvatarId) : '';
}

function getSavedRoomCode(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('room')) return null;
    const saved = window.sessionStorage.getItem('krilltiefe_active_room_code');
    return saved ? saved.trim().toUpperCase() : null;
  } catch {
    return null;
  }
}

function setSavedRoomCode(code: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (code) {
      window.sessionStorage.setItem('krilltiefe_active_room_code', code);
    } else {
      window.sessionStorage.removeItem('krilltiefe_active_room_code');
    }
  } catch {}
}

export interface ToastNotice {
  id: number;
  message: string;
  kind: 'info' | 'success' | 'warning' | 'error';
}

type TransportMode = 'detecting' | 'ws' | 'http';

interface HttpGameResponse {
  state?: RoomStatePayload;
  unchanged?: boolean;
  serverTime?: number;
  wordFeedback?: WordValidationResult;
  error?: string;
  reason?: string;
  left?: boolean;
  expired?: boolean;
  kicked?: boolean;
  transient?: boolean;
}

export function useGameSocket() {
  const [playerToken] = useState<string>(() => getOrCreatePlayerToken());
  const [playerName, setPlayerNameState] = useState<string>(() => getInitialPlayerName());
  const [playerColor, setPlayerColorState] = useState<string>(() => getInitialPlayerColor());
  const [playerAvatar, setPlayerAvatarState] = useState<AvatarId | ''>(() =>
    getInitialPlayerAvatar()
  );
  const [transport, setTransport] = useState<TransportMode>('detecting');
  const [wsOpen, setWsOpen] = useState(false);
  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [roomState, setRoomState] = useState<RoomStatePayload | null>(null);
  const [liveTypingPreview, setLiveTypingPreview] = useState<TypingPreviewState | null>(null);
  const [reactions, setReactions] = useState<ReactionEvent[]>([]);
  const [lastWordFeedback, setLastWordFeedback] = useState<WordValidationResult | null>(null);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const liveTypingRef = useRef<TypingPreviewState | null>(null);
  const activeRoomCodeRef = useRef<string | null>(getSavedRoomCode());
  const roomStateRef = useRef<RoomStatePayload | null>(null);
  const playerNameRef = useRef<string>(playerName);
  const playerColorRef = useRef<string>(playerColor);
  const playerAvatarRef = useRef<AvatarId | ''>(playerAvatar);
  const transportRef = useRef<TransportMode>('detecting');
  const hasEverOpenedWsRef = useRef(false);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectBannerTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const toastIdRef = useRef(1);
  const pollInFlightRef = useRef(false);
  const hasRttOffsetRef = useRef(false);
  const serverOffsetRef = useRef(0);
  const consecutiveExpiredRef = useRef(0);
  const autoRejoinPendingRef = useRef(false);
  const sessionEpochRef = useRef(1);
  const prevPhaseRef = useRef<string | null>(null);
  const prevTurnNumberRef = useRef<number | null>(null);
  const seenReactionIdsRef = useRef<Set<string>>(new Set());
  const reactionTimersRef = useRef<Set<number>>(new Set());
  const lastReactionAtRef = useRef<number>(0);
  const lastAppliedVersionRef = useRef<{
    code: string;
    version: number;
    phase: string;
    round: number;
    turn: number;
  } | null>(null);

  const pushToast = useCallback(
    (message: string, kind: 'info' | 'success' | 'warning' | 'error' = 'info') => {
      const id = toastIdRef.current++;
      setToasts((prev) => [...prev.slice(-3), { id, message, kind }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const updateLiveTyping = useCallback((next: TypingPreviewState | null) => {
    liveTypingRef.current = next;
    setLiveTypingPreview(next);
  }, []);

  const clearReactions = useCallback(() => {
    for (const t of reactionTimersRef.current) {
      window.clearTimeout(t);
    }
    reactionTimersRef.current.clear();
    seenReactionIdsRef.current.clear();
    lastReactionAtRef.current = 0;
    setReactions([]);
  }, []);

  const ingestReactions = useCallback((incoming: ReactionEvent[]) => {
    if (!Array.isArray(incoming) || incoming.length === 0) return;
    const seen = seenReactionIdsRef.current;
    const fresh: ReactionEvent[] = [];
    for (const item of incoming) {
      if (!item || !item.id || seen.has(item.id)) continue;
      seen.add(item.id);
      if (item.createdAt > lastReactionAtRef.current) {
        lastReactionAtRef.current = item.createdAt;
      }
      fresh.push(item);
    }
    if (seen.size > 64) {
      const keep = Array.from(seen).slice(-32);
      seenReactionIdsRef.current = new Set(keep);
    }
    if (fresh.length === 0) return;
    setReactions((prev) => [...prev, ...fresh].slice(-10));
    for (const item of fresh) {
      const timer = window.setTimeout(() => {
        reactionTimersRef.current.delete(timer);
        setReactions((prev) => prev.filter((r) => r.id !== item.id));
      }, 3800);
      reactionTimersRef.current.add(timer);
    }
  }, []);

  const clearActiveRoomSession = useCallback(() => {
    sessionEpochRef.current += 1;
    activeRoomCodeRef.current = null;
    roomStateRef.current = null;
    lastAppliedVersionRef.current = null;
    prevPhaseRef.current = null;
    prevTurnNumberRef.current = null;
    autoRejoinPendingRef.current = false;
    setSavedRoomCode(null);
    consecutiveExpiredRef.current = 0;
    setRoomState(null);
    setLastWordFeedback(null);
    updateLiveTyping(null);
    clearReactions();
  }, [clearReactions, updateLiveTyping]);

  const applyRoomStateUpdate = useCallback(
    (nextState: RoomStatePayload, forceAcceptVersion = false) => {
      const last = lastAppliedVersionRef.current;
      if (!forceAcceptVersion && last && last.code === nextState.code) {
        const nextVer = typeof nextState.stateVersion === 'number' ? nextState.stateVersion : 0;
        if (nextVer > 0 && last.version > 0 && nextVer < last.version) {
          return;
        }
        if (
          (nextVer === 0 || last.version === 0) &&
          nextState.phase === last.phase &&
          nextState.currentRound === last.round &&
          nextState.turnNumber < last.turn
        ) {
          return;
        }
      }

      lastAppliedVersionRef.current = {
        code: nextState.code,
        version: typeof nextState.stateVersion === 'number' ? nextState.stateVersion : 0,
        phase: nextState.phase,
        round: nextState.currentRound,
        turn: nextState.turnNumber,
      };
      activeRoomCodeRef.current = nextState.code;
      roomStateRef.current = nextState;
      autoRejoinPendingRef.current = false;
      setSavedRoomCode(nextState.code);
      consecutiveExpiredRef.current = 0;

      const rawOffset = nextState.serverTime - Date.now();
      if (!hasRttOffsetRef.current || Math.abs(rawOffset - serverOffsetRef.current) > 1500) {
        serverOffsetRef.current = rawOffset;
        setServerOffsetMs(rawOffset);
      }

      const prevPhase = prevPhaseRef.current;
      const prevTurn = prevTurnNumberRef.current;
      prevPhaseRef.current = nextState.phase;
      prevTurnNumberRef.current = nextState.turnNumber;

      if (prevTurn !== null && prevTurn !== nextState.turnNumber) {
        setLastWordFeedback(null);
      }
      if (prevPhase !== nextState.phase) {
        if (nextState.phase === 'PLAYING' && prevPhase === 'COUNTDOWN') {
          soundFX.playRoundStart();
          setLastWordFeedback(null);
        } else if (nextState.phase === 'GAME_OVER' && prevPhase !== null) {
          soundFX.playVictory();
        } else if (nextState.phase === 'LOBBY') {
          setLastWordFeedback(null);
        }
      }

      if (nextState.phase !== 'PLAYING') {
        if (liveTypingRef.current !== null) {
          updateLiveTyping(null);
        }
      } else {
        const inc =
          nextState.typingPreview &&
          nextState.typingPreview.turnNumber === nextState.turnNumber &&
          nextState.typingPreview.playerId === nextState.activePlayerId
            ? nextState.typingPreview
            : null;
        const cur = liveTypingRef.current;
        if (
          (prevTurn !== null && prevTurn !== nextState.turnNumber) ||
          (cur &&
            (cur.turnNumber !== nextState.turnNumber || cur.playerId !== nextState.activePlayerId))
        ) {
          updateLiveTyping(inc);
        } else if (inc && (!cur || inc.updatedAt >= cur.updatedAt)) {
          if (!cur || cur.text !== inc.text || cur.updatedAt !== inc.updatedAt) {
            updateLiveTyping(inc);
          }
        }
      }

      if (Array.isArray(nextState.recentReactions) && nextState.recentReactions.length > 0) {
        ingestReactions(nextState.recentReactions);
      }

      setRoomState(nextState);
    },
    [ingestReactions, updateLiveTyping]
  );

  const applyWordFeedback = useCallback((result: WordValidationResult) => {
    setLastWordFeedback(result);
    if (result.accepted) {
      if (result.rarityTier === 'krillion') {
        soundFX.playKrillion();
      } else {
        soundFX.playAccepted();
      }
    } else {
      soundFX.playRejected();
    }
  }, []);

  const setPlayerName = useCallback((name: string) => {
    const clean = name.slice(0, 22);
    setPlayerNameState(clean);
    playerNameRef.current = clean;
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('krilltiefe_player_name', clean);
    }
  }, []);

  const setPlayerProfile = useCallback((patch: { color?: string; avatar?: AvatarId }) => {
    if (patch.color && (PLAYER_COLORS as readonly string[]).includes(patch.color)) {
      setPlayerColorState(patch.color);
      playerColorRef.current = patch.color;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('krilltiefe_player_color', patch.color);
      }
    }
    if (patch.avatar && (AVATAR_IDS as readonly string[]).includes(patch.avatar)) {
      setPlayerAvatarState(patch.avatar);
      playerAvatarRef.current = patch.avatar;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('krilltiefe_player_avatar', patch.avatar);
      }
    }
  }, []);

  const switchToHttpMode = useCallback(() => {
    transportRef.current = 'http';
    setTransport('http');
    setWsOpen(false);
    setConnected(true);
    setReconnecting(false);
    if (reconnectBannerTimerRef.current) {
      window.clearTimeout(reconnectBannerTimerRef.current);
      reconnectBannerTimerRef.current = null;
    }
    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (pingTimerRef.current) {
      window.clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.onerror = null;
      wsRef.current.close();
      wsRef.current = null;
    }

    // Auto-restore saved room session if page refreshed in HTTP mode
    const savedCode = activeRoomCodeRef.current;
    if (savedCode) {
      const epoch = sessionEpochRef.current;
      if (!roomStateRef.current) {
        autoRejoinPendingRef.current = true;
      }
      void fetch(apiUrl('/api/game'), {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'join_room',
          roomCode: savedCode,
          playerName: playerNameRef.current || 'Spieler',
          playerToken,
          ...(playerColorRef.current ? { color: playerColorRef.current } : {}),
          ...(playerAvatarRef.current ? { avatar: playerAvatarRef.current } : {}),
        }),
      })
        .then(async (r) => ({ status: r.status, data: await safeJson<HttpGameResponse>(r) }))
        .then(({ status, data }) => {
          if (sessionEpochRef.current !== epoch) return;
          if (data?.state) {
            applyRoomStateUpdate(data.state, true);
          } else if (status === 404 && !data?.transient && !roomStateRef.current) {
            clearActiveRoomSession();
          } else {
            autoRejoinPendingRef.current = false;
          }
        })
        .catch(() => {
          if (sessionEpochRef.current === epoch) {
            autoRejoinPendingRef.current = false;
          }
        });
    }
  }, [applyRoomStateUpdate, clearActiveRoomSession, playerToken]);

  const connectWebSocket = useCallback(() => {
    if (transportRef.current === 'http') return;
    if (
      wsRef.current &&
      (wsRef.current.readyState === WebSocket.OPEN ||
        wsRef.current.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const externalServerUrl = getExternalServerUrl();
    let wsUrl: string;
    if (externalServerUrl) {
      const parsed = new URL(externalServerUrl);
      const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      wsUrl = `${wsProto}//${parsed.host}/ws`;
    } else {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      wsUrl = `${protocol}//${window.location.host}/ws`;
    }

    let openedThisSocket = false;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    // Only auto-fallback to HTTP if WebSocket has NEVER succeeded yet
    const fallbackTimer = !hasEverOpenedWsRef.current
      ? window.setTimeout(() => {
          if (!openedThisSocket && ws.readyState !== WebSocket.OPEN) {
            switchToHttpMode();
          }
        }, 2500)
      : null;

    ws.onopen = () => {
      openedThisSocket = true;
      hasEverOpenedWsRef.current = true;
      if (fallbackTimer) window.clearTimeout(fallbackTimer);
      if (reconnectBannerTimerRef.current) {
        window.clearTimeout(reconnectBannerTimerRef.current);
        reconnectBannerTimerRef.current = null;
      }
      transportRef.current = 'ws';
      setTransport('ws');
      setWsOpen(true);
      setConnected(true);
      setReconnecting(false);
      reconnectAttemptRef.current = 0;

      ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));

      if (activeRoomCodeRef.current) {
        if (!roomStateRef.current) {
          autoRejoinPendingRef.current = true;
        }
        ws.send(
          JSON.stringify({
            type: 'join_room',
            roomCode: activeRoomCodeRef.current,
            playerName: playerNameRef.current || 'Spieler',
            playerToken,
            ...(playerColorRef.current ? { color: playerColorRef.current } : {}),
            ...(playerAvatarRef.current ? { avatar: playerAvatarRef.current } : {}),
          })
        );
      }

      if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
      pingTimerRef.current = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
        }
      }, 10_000);
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as ServerToClientMessage;
        if (msg.type === 'pong') {
          const rtt = Date.now() - msg.ts;
          const estimatedServerNow = msg.serverTime + Math.round(rtt / 2);
          const calibrated = estimatedServerNow - Date.now();
          hasRttOffsetRef.current = true;
          serverOffsetRef.current = calibrated;
          setServerOffsetMs(calibrated);
          return;
        }
        if (msg.type === 'room_state') {
          applyRoomStateUpdate(msg.state);
          return;
        }
        if (msg.type === 'typing_preview') {
          const currentRoom = roomStateRef.current;
          const preview = msg.preview;
          if (
            currentRoom &&
            currentRoom.phase === 'PLAYING' &&
            preview &&
            preview.turnNumber === currentRoom.turnNumber &&
            preview.playerId === currentRoom.activePlayerId
          ) {
            const cur = liveTypingRef.current;
            if (
              !cur ||
              cur.turnNumber !== preview.turnNumber ||
              cur.playerId !== preview.playerId ||
              preview.updatedAt >= cur.updatedAt
            ) {
              updateLiveTyping(preview);
            }
          }
          return;
        }
        if (msg.type === 'reaction') {
          if (msg.reaction) ingestReactions([msg.reaction]);
          return;
        }
        if (msg.type === 'word_feedback') {
          applyWordFeedback(msg.result);
          return;
        }
        if (msg.type === 'player_event') {
          pushToast(msg.message, msg.kind);
          return;
        }
        if (msg.type === 'error') {
          if (
            autoRejoinPendingRef.current &&
            !roomStateRef.current &&
            msg.message.toLowerCase().includes('nicht gefunden')
          ) {
            clearActiveRoomSession();
            return;
          }
          autoRejoinPendingRef.current = false;
          pushToast(msg.message, 'error');
          return;
        }
        if (msg.type === 'room_expired') {
          if (!msg.code || msg.code === activeRoomCodeRef.current) {
            const wasSilentAutoRejoin = autoRejoinPendingRef.current && !roomStateRef.current;
            clearActiveRoomSession();
            if (!wasSilentAutoRejoin) {
              pushToast(msg.reason || 'Dieser Spielraum ist nicht mehr aktiv.', 'warning');
            }
          }
          return;
        }
        if (msg.type === 'kicked') {
          clearActiveRoomSession();
          pushToast(msg.reason, 'error');
        }
      } catch {}
    };

    ws.onclose = () => {
      if (fallbackTimer) window.clearTimeout(fallbackTimer);
      if (pingTimerRef.current) {
        window.clearInterval(pingTimerRef.current);
        pingTimerRef.current = null;
      }
      if (wsRef.current === ws) {
        wsRef.current = null;
      }
      setWsOpen(false);

      // Only switch permanently to HTTP if WebSocket NEVER worked (serverless host)
      if (!hasEverOpenedWsRef.current && !openedThisSocket) {
        switchToHttpMode();
        return;
      }

      const attempt = reconnectAttemptRef.current++;

      // Silent fast reconnect first; only show banner if reconnect takes > 2s
      if (!reconnectBannerTimerRef.current) {
        reconnectBannerTimerRef.current = window.setTimeout(() => {
          reconnectBannerTimerRef.current = null;
          if (
            transportRef.current === 'ws' &&
            (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN)
          ) {
            setReconnecting(true);
          }
        }, 2000);
      }

      const delay = Math.min(3000, attempt === 0 ? 250 : attempt === 1 ? 650 : 1200 * attempt);
      reconnectTimerRef.current = window.setTimeout(() => {
        connectWebSocket();
      }, delay);
    };
  }, [
    applyRoomStateUpdate,
    applyWordFeedback,
    clearActiveRoomSession,
    ingestReactions,
    playerToken,
    pushToast,
    switchToHttpMode,
    updateLiveTyping,
  ]);

  // Detect backend capability on startup (/api/health)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(apiUrl('/api/health'), { cache: 'no-store' });
        if (!res.ok) throw new Error('Health failed');
        const data = await safeJson<{ mode?: string }>(res);
        if (cancelled) return;
        if (data?.mode === 'http-serverless') {
          switchToHttpMode();
        } else {
          connectWebSocket();
        }
      } catch {
        if (!cancelled) {
          connectWebSocket();
        }
      }
    })();

    const handleVisibilityOrOnline = () => {
      if (document.visibilityState === 'visible' && transportRef.current === 'ws') {
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
          reconnectAttemptRef.current = 0;
          connectWebSocket();
        } else if (activeRoomCodeRef.current) {
          wsRef.current.send(JSON.stringify({ type: 'sync_state' }));
        }
      }
    };
    window.addEventListener('online', handleVisibilityOrOnline);
    document.addEventListener('visibilitychange', handleVisibilityOrOnline);

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleVisibilityOrOnline);
      document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
      if (reconnectBannerTimerRef.current) window.clearTimeout(reconnectBannerTimerRef.current);
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
      for (const t of reactionTimersRef.current) {
        window.clearTimeout(t);
      }
      reactionTimersRef.current.clear();
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, [connectWebSocket, switchToHttpMode]);

  // Adaptive HTTP polling in HTTP mode OR immediately whenever WS is not open inside a room
  useEffect(() => {
    const shouldHttpPoll = Boolean(roomState?.code) && (transport === 'http' || !wsOpen);
    if (!shouldHttpPoll) return;

    const intervalMs =
      roomState?.phase === 'PLAYING' || roomState?.phase === 'COUNTDOWN' ? 450 : 1200;

    const runPoll = async () => {
      if (document.hidden) return;
      const requestCode = activeRoomCodeRef.current;
      if (pollInFlightRef.current || !requestCode) return;
      const epoch = sessionEpochRef.current;
      pollInFlightRef.current = true;
      try {
        const lastApplied = lastAppliedVersionRef.current;
        const sinceVersion =
          lastApplied && lastApplied.code === requestCode && lastApplied.version > 0
            ? lastApplied.version
            : 0;
        const typingAt = liveTypingRef.current?.updatedAt ?? 0;
        const reactionAt = lastReactionAtRef.current;
        const query = new URLSearchParams({
          code: requestCode,
          playerId: playerToken,
        });
        if (sinceVersion > 0) {
          query.set('sinceVersion', String(sinceVersion));
          query.set('typingAt', String(typingAt));
          query.set('reactionAt', String(reactionAt));
        }
        const res = await fetch(apiUrl(`/api/game?${query.toString()}`), { cache: 'no-store' });
        if (sessionEpochRef.current !== epoch || activeRoomCodeRef.current !== requestCode) {
          return;
        }
        const data = await safeJson<HttpGameResponse>(res);
        if (sessionEpochRef.current !== epoch || activeRoomCodeRef.current !== requestCode) {
          return;
        }
        if (!data) return;

        if (res.status === 404 && data.expired && !data.transient) {
          consecutiveExpiredRef.current += 1;
          if (consecutiveExpiredRef.current >= REQUIRED_EXPIRED_CONFIRMATIONS) {
            clearActiveRoomSession();
            pushToast(
              data.reason || data.error || 'Dieser Spielraum existiert nicht mehr.',
              'warning'
            );
          }
          return;
        }
        if (res.status >= 500 || data.transient || !res.ok) return;
        if (data.unchanged) {
          consecutiveExpiredRef.current = 0;
          if (typeof data.serverTime === 'number') {
            const rawOffset = data.serverTime - Date.now();
            if (Math.abs(rawOffset - serverOffsetRef.current) > 2000) {
              serverOffsetRef.current = rawOffset;
              setServerOffsetMs(rawOffset);
            }
          }
          return;
        }
        if (data.kicked) {
          clearActiveRoomSession();
          pushToast(data.reason || 'Du bist nicht mehr im Raum.', 'error');
          return;
        }
        if (data.state) {
          applyRoomStateUpdate(data.state);
        }
      } catch {
        // Ignore transient poll glitches without touching active room session
      } finally {
        pollInFlightRef.current = false;
      }
    };

    const id = window.setInterval(() => {
      void runPoll();
    }, intervalMs);

    const onVisibleOrOnline = () => {
      if (document.visibilityState === 'visible') {
        void runPoll();
      }
    };
    document.addEventListener('visibilitychange', onVisibleOrOnline);
    window.addEventListener('online', onVisibleOrOnline);

    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibleOrOnline);
      window.removeEventListener('online', onVisibleOrOnline);
    };
  }, [
    transport,
    wsOpen,
    roomState?.code,
    roomState?.phase,
    playerToken,
    applyRoomStateUpdate,
    clearActiveRoomSession,
    pushToast,
  ]);

  const sendHttpAction = useCallback(
    async (payload: Record<string, unknown>) => {
      const actionType = String(payload.type || '');
      const isJoinOrCreate = actionType === 'create_room' || actionType === 'join_room';
      const isLeave = actionType === 'leave_room';
      const isSilent = actionType === 'typing_preview';
      const requestCode = String(payload.roomCode ?? activeRoomCodeRef.current ?? '')
        .trim()
        .toUpperCase();
      if (isSilent && !requestCode) return;
      const epoch = sessionEpochRef.current;

      try {
        const res = await fetch(apiUrl('/api/game'), {
          method: 'POST',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...payload,
            playerToken,
            roomCode: requestCode,
          }),
        });
        if (isLeave || isSilent) return;
        if (sessionEpochRef.current !== epoch) return;
        if (!isJoinOrCreate && requestCode && activeRoomCodeRef.current !== requestCode) return;

        const data = await safeJson<HttpGameResponse>(res);
        if (sessionEpochRef.current !== epoch) return;
        if (!isJoinOrCreate && requestCode && activeRoomCodeRef.current !== requestCode) return;

        if (res.status === 429) {
          if (actionType !== 'sync_state' && actionType !== 'send_reaction') {
            pushToast(data?.error || 'Zu viele Anfragen – bitte kurz warten.', 'warning');
          }
          return;
        }
        if (res.status >= 500 || data?.transient) {
          if (actionType !== 'sync_state') {
            pushToast(data?.error || 'Kurzer Server-Hänger – bitte nochmal versuchen.', 'warning');
          }
          return;
        }
        if (!data) {
          if (actionType !== 'sync_state') {
            pushToast('Serverantwort konnte nicht gelesen werden.', 'error');
          }
          return;
        }
        if (data.left) {
          clearActiveRoomSession();
          return;
        }
        if (data.kicked) {
          clearActiveRoomSession();
          pushToast(data.reason || data.error || 'Du bist nicht mehr im Raum.', 'error');
          return;
        }
        if (res.status === 404 && data.expired && !data.transient && !isJoinOrCreate) {
          consecutiveExpiredRef.current += 1;
          if (consecutiveExpiredRef.current >= REQUIRED_EXPIRED_CONFIRMATIONS) {
            clearActiveRoomSession();
            pushToast(data.error || 'Dieser Spielraum existiert nicht mehr.', 'warning');
          } else if (actionType !== 'sync_state') {
            pushToast('Verbindung zum Raum wird geprüft...', 'warning');
          }
          return;
        }
        if (data.error) {
          pushToast(data.error, 'error');
        }
        if (data.wordFeedback) {
          applyWordFeedback(data.wordFeedback);
        }
        if (data.state) {
          applyRoomStateUpdate(data.state, isJoinOrCreate);
          if (
            isJoinOrCreate &&
            wsRef.current &&
            wsRef.current.readyState === WebSocket.OPEN
          ) {
            wsRef.current.send(
              JSON.stringify({
                type: 'join_room',
                roomCode: data.state.code,
                playerName: playerNameRef.current || 'Spieler',
                playerToken,
              })
            );
          }
        }
      } catch {
        if (!isLeave && !isSilent && actionType !== 'sync_state') {
          pushToast('Server nicht erreichbar.', 'error');
        }
      }
    },
    [applyRoomStateUpdate, applyWordFeedback, clearActiveRoomSession, playerToken, pushToast]
  );

  const sendMessage = useCallback(
    (msg: ClientToServerMessage) => {
      if (msg.type === 'typing_preview' && !activeRoomCodeRef.current) {
        return false;
      }
      if (transportRef.current === 'http') {
        void sendHttpAction(msg as unknown as Record<string, unknown>);
        return true;
      }

      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        // Immediate fallback to HTTP if WS is momentarily unavailable
        void sendHttpAction(msg as unknown as Record<string, unknown>);
        return true;
      }
      ws.send(JSON.stringify(msg));
      return true;
    },
    [sendHttpAction]
  );

  const createRoom = useCallback(
    (name: string, settings?: Partial<RoomSettings>) => {
      const cleanName = name.trim() || 'Spieler 1';
      autoRejoinPendingRef.current = false;
      consecutiveExpiredRef.current = 0;
      setPlayerName(cleanName);
      setLastWordFeedback(null);
      return sendMessage({
        type: 'create_room',
        playerName: cleanName,
        playerToken,
        settings,
        ...(playerColorRef.current ? { color: playerColorRef.current } : {}),
        ...(playerAvatarRef.current ? { avatar: playerAvatarRef.current } : {}),
      });
    },
    [playerToken, sendMessage, setPlayerName]
  );

  const joinRoom = useCallback(
    (code: string, name: string) => {
      const cleanCode = code.trim().toUpperCase();
      if (!cleanCode) {
        pushToast('Bitte Raumcode eingeben.', 'warning');
        return false;
      }
      const cleanName = name.trim() || 'Spieler';
      autoRejoinPendingRef.current = false;
      consecutiveExpiredRef.current = 0;
      setPlayerName(cleanName);
      setLastWordFeedback(null);
      return sendMessage({
        type: 'join_room',
        roomCode: cleanCode,
        playerName: cleanName,
        playerToken,
        ...(playerColorRef.current ? { color: playerColorRef.current } : {}),
        ...(playerAvatarRef.current ? { avatar: playerAvatarRef.current } : {}),
      });
    },
    [playerToken, pushToast, sendMessage, setPlayerName]
  );

  const leaveRoom = useCallback(() => {
    const code = activeRoomCodeRef.current;
    clearActiveRoomSession();
    if (code) {
      const ws = wsRef.current;
      if (transportRef.current === 'ws' && ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'leave_room' }));
      } else {
        void sendHttpAction({ type: 'leave_room', roomCode: code });
      }
    }
    const url = new URL(window.location.href);
    if (url.searchParams.has('room')) {
      url.searchParams.delete('room');
      window.history.replaceState({}, '', url.toString());
    }
  }, [clearActiveRoomSession, sendHttpAction]);

  return {
    playerToken,
    playerName,
    setPlayerName,
    playerColor,
    playerAvatar,
    setPlayerProfile,
    transport,
    connected,
    reconnecting,
    roomState,
    liveTypingPreview,
    reactions,
    lastWordFeedback,
    setLastWordFeedback,
    toasts,
    serverOffsetMs,
    createRoom,
    joinRoom,
    leaveRoom,
    sendMessage,
    pushToast,
  };
}

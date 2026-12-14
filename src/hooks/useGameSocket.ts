import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ClientToServerMessage,
  RoomSettings,
  RoomStatePayload,
  ServerToClientMessage,
  WordValidationResult,
} from '../shared/types.ts';
import { soundFX } from '../utils/sound.ts';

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

const EXTERNAL_SERVER_URL =
  ((import.meta as { env?: Record<string, string | undefined> }).env?.VITE_SERVER_URL)?.replace(
    /\/$/,
    ''
  ) || '';

function apiUrl(path: string): string {
  return EXTERNAL_SERVER_URL ? `${EXTERNAL_SERVER_URL}${path}` : path;
}

export function useGameSocket() {
  const [playerToken] = useState<string>(() => getOrCreatePlayerToken());
  const [playerName, setPlayerNameState] = useState<string>(() => getInitialPlayerName());
  const [transport, setTransport] = useState<TransportMode>('detecting');
  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [roomState, setRoomState] = useState<RoomStatePayload | null>(null);
  const [lastWordFeedback, setLastWordFeedback] = useState<WordValidationResult | null>(null);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const activeRoomCodeRef = useRef<string | null>(getSavedRoomCode());
  const playerNameRef = useRef<string>(playerName);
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

  const clearActiveRoomSession = useCallback(() => {
    activeRoomCodeRef.current = null;
    setSavedRoomCode(null);
    consecutiveExpiredRef.current = 0;
    setRoomState(null);
    setLastWordFeedback(null);
  }, []);

  const applyRoomStateUpdate = useCallback((nextState: RoomStatePayload) => {
    activeRoomCodeRef.current = nextState.code;
    setSavedRoomCode(nextState.code);
    consecutiveExpiredRef.current = 0;

    const rawOffset = nextState.serverTime - Date.now();
    if (!hasRttOffsetRef.current || Math.abs(rawOffset - serverOffsetRef.current) > 1500) {
      serverOffsetRef.current = rawOffset;
      setServerOffsetMs(rawOffset);
    }
    setRoomState((prev) => {
      if (prev?.turnNumber !== nextState.turnNumber) {
        setLastWordFeedback(null);
      }
      if (prev?.phase !== nextState.phase) {
        if (nextState.phase === 'PLAYING' && prev?.phase === 'COUNTDOWN') {
          soundFX.playRoundStart();
          setLastWordFeedback(null);
        } else if (nextState.phase === 'GAME_OVER') {
          soundFX.playVictory();
        } else if (nextState.phase === 'LOBBY') {
          setLastWordFeedback(null);
        }
      }
      return nextState;
    });
  }, []);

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

  const switchToHttpMode = useCallback(() => {
    transportRef.current = 'http';
    setTransport('http');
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
    if (activeRoomCodeRef.current) {
      void fetch(apiUrl('/api/game'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'join_room',
          roomCode: activeRoomCodeRef.current,
          playerName: playerNameRef.current || 'Spieler',
          playerToken,
        }),
      })
        .then((r) => r.json())
        .then((data: { state?: RoomStatePayload; error?: string }) => {
          if (data.state) {
            applyRoomStateUpdate(data.state);
          } else {
            clearActiveRoomSession();
          }
        })
        .catch(() => {});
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

    let wsUrl: string;
    if (EXTERNAL_SERVER_URL) {
      const parsed = new URL(EXTERNAL_SERVER_URL);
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
      setConnected(true);
      setReconnecting(false);
      reconnectAttemptRef.current = 0;

      ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));

      if (activeRoomCodeRef.current) {
        ws.send(
          JSON.stringify({
            type: 'join_room',
            roomCode: activeRoomCodeRef.current,
            playerName: playerNameRef.current || 'Spieler',
            playerToken,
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
        if (msg.type === 'word_feedback') {
          applyWordFeedback(msg.result);
          return;
        }
        if (msg.type === 'player_event') {
          pushToast(msg.message, msg.kind);
          return;
        }
        if (msg.type === 'error') {
          pushToast(msg.message, 'error');
          return;
        }
        if (msg.type === 'room_expired') {
          if (!msg.code || msg.code === activeRoomCodeRef.current) {
            clearActiveRoomSession();
            pushToast(msg.reason || 'Dieser Spielraum ist nicht mehr aktiv.', 'warning');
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
    playerToken,
    pushToast,
    switchToHttpMode,
  ]);

  // Detect backend capability on startup (/api/health)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(apiUrl('/api/health'));
        if (!res.ok) throw new Error('Health failed');
        const data = (await res.json()) as { mode?: string };
        if (cancelled) return;
        if (data.mode === 'http-serverless') {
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
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, [connectWebSocket, switchToHttpMode]);

  // Adaptive HTTP Polling in HTTP mode OR temporarily while WS is reconnecting inside a room
  useEffect(() => {
    const shouldHttpPoll =
      Boolean(roomState?.code) && (transport === 'http' || reconnecting);
    if (!shouldHttpPoll) return;

    const intervalMs =
      roomState?.phase === 'PLAYING' || roomState?.phase === 'COUNTDOWN' ? 450 : 1200;

    const id = window.setInterval(async () => {
      if (pollInFlightRef.current || !activeRoomCodeRef.current) return;
      pollInFlightRef.current = true;
      try {
        const res = await fetch(
          apiUrl(
            `/api/game?code=${encodeURIComponent(activeRoomCodeRef.current)}&playerId=${encodeURIComponent(playerToken)}`
          )
        );
        const data = (await res.json()) as {
          state?: RoomStatePayload;
          kicked?: boolean;
          expired?: boolean;
          reason?: string;
          error?: string;
        };
        if (data.expired && res.status === 404) {
          consecutiveExpiredRef.current += 1;
          // Require 2 consecutive confirmed expirations before exiting room UI
          if (consecutiveExpiredRef.current >= 2) {
            clearActiveRoomSession();
            pushToast(
              data.reason || data.error || 'Dieser Spielraum existiert nicht mehr.',
              'warning'
            );
          }
          return;
        }
        if (!res.ok) return;
        if (data.kicked) {
          clearActiveRoomSession();
          pushToast(data.reason || 'Du bist nicht mehr im Raum.', 'error');
          return;
        }
        if (data.state) {
          applyRoomStateUpdate(data.state);
        }
      } catch {
        // Ignore transient poll glitches
      } finally {
        pollInFlightRef.current = false;
      }
    }, intervalMs);

    return () => window.clearInterval(id);
  }, [
    transport,
    reconnecting,
    roomState?.code,
    roomState?.phase,
    playerToken,
    applyRoomStateUpdate,
    clearActiveRoomSession,
    pushToast,
  ]);

  const sendHttpAction = useCallback(
    async (payload: Record<string, unknown>) => {
      try {
        const res = await fetch(apiUrl('/api/game'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...payload,
            playerToken,
            roomCode: payload.roomCode ?? activeRoomCodeRef.current ?? '',
          }),
        });
        const data = (await res.json()) as {
          state?: RoomStatePayload;
          wordFeedback?: WordValidationResult;
          error?: string;
          left?: boolean;
          expired?: boolean;
        };
        if (data.left) {
          clearActiveRoomSession();
          return;
        }
        if (data.expired) {
          clearActiveRoomSession();
          pushToast(data.error || 'Dieser Spielraum existiert nicht mehr.', 'warning');
          return;
        }
        if (data.error) {
          pushToast(data.error, 'error');
        }
        if (data.wordFeedback) {
          applyWordFeedback(data.wordFeedback);
        }
        if (data.state) {
          applyRoomStateUpdate(data.state);
          if (
            (payload.type === 'create_room' || payload.type === 'join_room') &&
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
        pushToast('Server nicht erreichbar.', 'error');
      }
    },
    [applyRoomStateUpdate, applyWordFeedback, clearActiveRoomSession, playerToken, pushToast]
  );

  const sendMessage = useCallback(
    (msg: ClientToServerMessage) => {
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
      setPlayerName(cleanName);
      setLastWordFeedback(null);
      return sendMessage({
        type: 'create_room',
        playerName: cleanName,
        playerToken,
        settings,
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
      setPlayerName(cleanName);
      setLastWordFeedback(null);
      return sendMessage({
        type: 'join_room',
        roomCode: cleanCode,
        playerName: cleanName,
        playerToken,
      });
    },
    [playerToken, pushToast, sendMessage, setPlayerName]
  );

  const leaveRoom = useCallback(() => {
    const code = activeRoomCodeRef.current;
    clearActiveRoomSession();
    if (transportRef.current === 'http' && code) {
      void sendHttpAction({ type: 'leave_room', roomCode: code });
    } else if (code) {
      sendMessage({ type: 'leave_room', roomCode: code } as unknown as ClientToServerMessage);
    }
    const url = new URL(window.location.href);
    if (url.searchParams.has('room')) {
      url.searchParams.delete('room');
      window.history.replaceState({}, '', url.toString());
    }
  }, [clearActiveRoomSession, sendHttpAction, sendMessage]);

  return {
    playerToken,
    playerName,
    setPlayerName,
    transport,
    connected,
    reconnecting,
    roomState,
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

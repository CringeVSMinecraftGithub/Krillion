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
  const key = 'krilltiefe_player_token';
  let token = localStorage.getItem(key);
  if (!token) {
    token =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `kt_${Math.random().toString(36).slice(2, 12)}_${Date.now()}`;
    localStorage.setItem(key, token);
  }
  return token;
}

export interface ToastNotice {
  id: number;
  message: string;
  kind: 'info' | 'success' | 'warning' | 'error';
}

export function useGameSocket() {
  const [playerToken] = useState<string>(() => getOrCreatePlayerToken());
  const [playerName, setPlayerNameState] = useState<string>(
    () => localStorage.getItem('krilltiefe_player_name') || ''
  );
  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [roomState, setRoomState] = useState<RoomStatePayload | null>(null);
  const [lastWordFeedback, setLastWordFeedback] = useState<WordValidationResult | null>(null);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const activeRoomCodeRef = useRef<string | null>(null);
  const playerNameRef = useRef<string>(playerName);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const toastIdRef = useRef(1);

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

  const setPlayerName = useCallback((name: string) => {
    const clean = name.slice(0, 22);
    setPlayerNameState(clean);
    playerNameRef.current = clean;
    localStorage.setItem('krilltiefe_player_name', clean);
  }, []);

  const sendMessage = useCallback((msg: ClientToServerMessage) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      pushToast('Verbindung wird wiederhergestellt...', 'warning');
      return false;
    }
    ws.send(JSON.stringify(msg));
    return true;
  }, [pushToast]);

  const connect = useCallback(() => {
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      setReconnecting(false);
      reconnectAttemptRef.current = 0;

      // Sync clock
      ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));

      // Rejoin active room automatically after brief drop
      if (activeRoomCodeRef.current) {
        ws.send(
          JSON.stringify({
            type: 'join_room',
            roomCode: activeRoomCodeRef.current,
            playerName: playerNameRef.current || 'Taucher',
            playerToken,
          })
        );
      }

      if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
      pingTimerRef.current = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
        }
      }, 15_000);
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as ServerToClientMessage;
        if (msg.type === 'pong') {
          const rtt = Date.now() - msg.ts;
          const estimatedServerNow = msg.serverTime + Math.round(rtt / 2);
          setServerOffsetMs(estimatedServerNow - Date.now());
          return;
        }

        if (msg.type === 'room_state') {
          activeRoomCodeRef.current = msg.state.code;
          setServerOffsetMs(msg.state.serverTime - Date.now());
          setRoomState((prev) => {
            if (prev?.phase !== msg.state.phase) {
              if (msg.state.phase === 'PLAYING' && prev?.phase === 'COUNTDOWN') {
                soundFX.playRoundStart();
                setLastWordFeedback(null);
              } else if (msg.state.phase === 'GAME_OVER') {
                soundFX.playVictory();
              } else if (msg.state.phase === 'LOBBY') {
                setLastWordFeedback(null);
              }
            }
            return msg.state;
          });
          return;
        }

        if (msg.type === 'word_feedback') {
          setLastWordFeedback(msg.result);
          if (msg.result.accepted) {
            if (msg.result.rarityTier === 'krillion') {
              soundFX.playKrillion();
            } else {
              soundFX.playAccepted();
            }
          } else {
            soundFX.playRejected();
          }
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

        if (msg.type === 'kicked') {
          activeRoomCodeRef.current = null;
          setRoomState(null);
          pushToast(msg.reason, 'error');
        }
      } catch {
        // Ignore malformed messages
      }
    };

    ws.onclose = () => {
      setConnected(false);
      if (pingTimerRef.current) {
        window.clearInterval(pingTimerRef.current);
        pingTimerRef.current = null;
      }
      setReconnecting(true);
      const attempt = reconnectAttemptRef.current++;
      const delay = Math.min(6000, 600 * Math.pow(1.6, attempt));
      reconnectTimerRef.current = window.setTimeout(() => {
        connect();
      }, delay);
    };
  }, [playerToken, pushToast]);

  useEffect(() => {
    connect();
    return () => {
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
      wsRef.current?.close();
    };
  }, [connect]);

  const createRoom = useCallback(
    (name: string, settings?: Partial<RoomSettings>) => {
      const cleanName = name.trim() || 'Taucher 1';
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
        pushToast('Bitte gib einen Beitrittscode ein.', 'warning');
        return false;
      }
      const cleanName = name.trim() || 'Taucher';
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
    activeRoomCodeRef.current = null;
    sendMessage({ type: 'leave_room' });
    setRoomState(null);
    setLastWordFeedback(null);
    // Clean URL ?room param if present
    const url = new URL(window.location.href);
    if (url.searchParams.has('room')) {
      url.searchParams.delete('room');
      window.history.replaceState({}, '', url.toString());
    }
  }, [sendMessage]);

  return {
    playerToken,
    playerName,
    setPlayerName,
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

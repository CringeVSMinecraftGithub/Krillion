import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Clock,
  Copy,
  Crown,
  Flame,
  Forward,
  Heart,
  Link2,
  Loader2,
  LogOut,
  Pause,
  Play,
  Repeat2,
  RotateCcw,
  Send,
  ShieldCheck,
  SkipForward,
  Skull,
  Sparkles,
  Square,
  Timer,
  Trophy,
  UserX,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  JOKER_CATALOG,
  MAX_JOKERS_PER_PLAYER,
  type ClientToServerMessage,
  type JokerDefinition,
  type JokerType,
  type PlayerInfo,
  type PlayerJoker,
  type RarityTier,
  type RoomSettings,
  type RoomStatePayload,
  type TypingPreviewState,
  type WordValidationResult,
} from '../shared/types.ts';
import { soundFX } from '../utils/sound.ts';
import { DepthVisualizer } from './DepthVisualizer.tsx';
import { LobbySettingsPanel } from './LobbySettingsPanel.tsx';

const MAX_PLAYER_LIVES = 6;

interface GameArenaProps {
  room: RoomStatePayload;
  transport: 'detecting' | 'ws' | 'http';
  liveTypingPreview: TypingPreviewState | null;
  serverOffsetMs: number;
  lastWordFeedback: WordValidationResult | null;
  onSendMessage: (msg: ClientToServerMessage) => boolean;
  onUpdateName: (name: string) => void;
  onLeaveRoom: () => void;
  onNotify: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}

function getTierColor(tier: RarityTier): string {
  switch (tier) {
    case 'krillion':
      return 'text-amber-300';
    case 'tiefsee':
      return 'text-[#00F5D4]';
    case 'schwarm':
      return 'text-sky-300';
    case 'plankton':
      return 'text-slate-300';
    default:
      return 'text-[#FF2A85]';
  }
}

function renderJokerIcon(type: JokerType, className = 'w-4 h-4') {
  switch (type) {
    case 'skip_pass':
      return <Forward className={className} />;
    case 'safe_round':
      return <ShieldCheck className={className} />;
    case 'extra_life':
      return <Heart className={`${className} fill-current`} />;
    case 'double_turn':
      return <Repeat2 className={className} />;
    case 'extra_time':
      return <Timer className={className} />;
    case 'double_points':
      return <Zap className={className} />;
  }
}

function getJokerAccentClasses(accent: JokerDefinition['accent']) {
  switch (accent) {
    case 'cyan':
      return {
        button: 'bg-[#00F5D4]/12 border-[#00F5D4]/50 text-cyan-100 hover:bg-[#00F5D4]/20 hover:border-[#00F5D4]',
        icon: 'text-[#00F5D4]',
        hint: 'text-cyan-300/85',
        selected: 'ring-2 ring-[#00F5D4]',
      };
    case 'emerald':
      return {
        button: 'bg-emerald-500/12 border-emerald-400/50 text-emerald-100 hover:bg-emerald-500/20 hover:border-emerald-300',
        icon: 'text-emerald-300',
        hint: 'text-emerald-300/85',
        selected: 'ring-2 ring-emerald-300',
      };
    case 'rose':
      return {
        button: 'bg-[#FF2A85]/12 border-[#FF2A85]/50 text-rose-100 hover:bg-[#FF2A85]/20 hover:border-[#FF2A85]',
        icon: 'text-[#FF2A85]',
        hint: 'text-rose-300/85',
        selected: 'ring-2 ring-[#FF2A85]',
      };
    case 'violet':
      return {
        button: 'bg-violet-500/15 border-violet-400/55 text-violet-100 hover:bg-violet-500/25 hover:border-violet-300',
        icon: 'text-violet-300',
        hint: 'text-violet-300/85',
        selected: 'ring-2 ring-violet-300',
      };
    case 'sky':
      return {
        button: 'bg-sky-500/12 border-sky-400/50 text-sky-100 hover:bg-sky-500/20 hover:border-sky-300',
        icon: 'text-sky-300',
        hint: 'text-sky-300/85',
        selected: 'ring-2 ring-sky-300',
      };
    case 'amber':
      return {
        button: 'bg-amber-400/12 border-amber-400/55 text-amber-100 hover:bg-amber-400/20 hover:border-amber-300',
        icon: 'text-amber-300',
        hint: 'text-amber-300/85',
        selected: 'ring-2 ring-amber-300',
      };
  }
}

export const GameArena: React.FC<GameArenaProps> = ({
  room,
  transport,
  liveTypingPreview,
  serverOffsetMs,
  lastWordFeedback,
  onSendMessage,
  onUpdateName,
  onLeaveRoom,
  onNotify,
}) => {
  const me = room.players.find((p) => p.id === room.myPlayerId);
  const isHost = Boolean(me?.isHost);
  const isMyTurn = room.phase === 'PLAYING' && room.activePlayerId === room.myPlayerId;
  const activePlayer = room.players.find((p) => p.id === room.activePlayerId);
  const targetDepthMeters = room.settings.targetDepthMeters ?? 20000;
  const jokersEnabled = room.settings.enableJokers ?? true;
  const myJokers = room.myJokers ?? [];

  const [wordInput, setWordInput] = useState('');
  const [nameEdit, setNameEdit] = useState(me?.name ?? '');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isShaking, setIsShaking] = useState(false);
  const [selectedDoubleTurnJokerId, setSelectedDoubleTurnJokerId] = useState<string | null>(null);
  const [pendingWord, setPendingWord] = useState<string | null>(null);
  const [localRejection, setLocalRejection] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const shakeTimerRef = useRef<number | null>(null);
  const pendingWordTimerRef = useRef<number | null>(null);
  const lastTickSecRef = useRef<number | null>(null);
  const prevTurnNumberRef = useRef<number>(0);
  const prevEventIdRef = useRef<number>(0);
  const jokerRoomCodeRef = useRef<string>(room.code);
  const seenJokerIdsRef = useRef<Set<string> | null>(null);
  const typingThrottleTimerRef = useRef<number | null>(null);
  const typingLastSentAtRef = useRef<number>(0);
  const typingLastSentTextRef = useRef<string>('');
  const typingPendingTextRef = useRef<string | null>(null);

  useEffect(() => {
    if (me?.name) setNameEdit(me.name);
  }, [me?.name]);

  useEffect(() => {
    if (room.phase === 'LOBBY') {
      prevTurnNumberRef.current = 0;
      prevEventIdRef.current = 0;
      lastTickSecRef.current = null;
    }
  }, [room.phase, room.code]);

  useEffect(() => {
    prevTurnNumberRef.current = 0;
    prevEventIdRef.current = 0;
    lastTickSecRef.current = null;
  }, [room.code]);

  // Smooth 50ms timer tick for live turn bar
  useEffect(() => {
    if (room.phase !== 'COUNTDOWN' && room.phase !== 'PLAYING') return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 50);
    return () => window.clearInterval(id);
  }, [room.phase, room.turnNumber, room.currentRound]);

  // Auto-focus input + chime when it becomes my turn
  useEffect(() => {
    if (room.phase === 'PLAYING' && isMyTurn && prevTurnNumberRef.current !== room.turnNumber) {
      prevTurnNumberRef.current = room.turnNumber;
      setWordInput('');
      lastTickSecRef.current = null;
      soundFX.playYourTurn();
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [room.phase, isMyTurn, room.turnNumber]);

  const clearPendingWord = () => {
    if (pendingWordTimerRef.current !== null) {
      window.clearTimeout(pendingWordTimerRef.current);
      pendingWordTimerRef.current = null;
    }
    setPendingWord(null);
  };

  const triggerInputShake = () => {
    setIsShaking(true);
    if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
    shakeTimerRef.current = window.setTimeout(() => {
      setIsShaking(false);
    }, 320);
  };

  // Trigger visual shake without unmounting input or deleting what user is typing next
  useEffect(() => {
    clearPendingWord();
    if (lastWordFeedback && !lastWordFeedback.accepted) {
      setLocalRejection(null);
      triggerInputShake();
      if (document.activeElement !== inputRef.current) {
        inputRef.current?.focus();
      }
    }
  }, [lastWordFeedback]);

  const cancelTypingThrottle = () => {
    if (typingThrottleTimerRef.current !== null) {
      window.clearTimeout(typingThrottleTimerRef.current);
      typingThrottleTimerRef.current = null;
    }
    typingPendingTextRef.current = null;
  };

  useEffect(() => {
    cancelTypingThrottle();
    clearPendingWord();
    setLocalRejection(null);
    typingLastSentAtRef.current = 0;
    typingLastSentTextRef.current = '';
    if (!isMyTurn) {
      setWordInput('');
    }
  }, [isMyTurn, room.turnNumber, room.code, room.phase]);

  useEffect(() => {
    return () => {
      if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
      if (pendingWordTimerRef.current !== null) window.clearTimeout(pendingWordTimerRef.current);
      cancelTypingThrottle();
    };
  }, []);

  // Sound effects on turn events (life lost + joker used)
  useEffect(() => {
    const ev = room.lastTurnEvent;
    if (!ev || ev.id === prevEventIdRef.current) return;
    prevEventIdRef.current = ev.id;
    if (ev.type === 'life_lost' || ev.type === 'eliminated') {
      soundFX.playLifeLost();
    } else if (ev.type === 'joker_used') {
      soundFX.playJokerUse();
    }
  }, [room.lastTurnEvent]);

  // Notify + chime whenever a brand-new joker is earned during play
  useEffect(() => {
    const jokers = room.myJokers ?? [];
    if (jokerRoomCodeRef.current !== room.code) {
      jokerRoomCodeRef.current = room.code;
      seenJokerIdsRef.current = new Set(jokers.map((j) => j.id));
      setSelectedDoubleTurnJokerId(null);
      return;
    }
    if (room.phase === 'LOBBY' || room.phase === 'COUNTDOWN') {
      seenJokerIdsRef.current = new Set(jokers.map((j) => j.id));
      setSelectedDoubleTurnJokerId(null);
      return;
    }
    if (seenJokerIdsRef.current === null) {
      seenJokerIdsRef.current = new Set(jokers.map((j) => j.id));
      return;
    }
    const seen = seenJokerIdsRef.current;
    const newlyEarned: PlayerJoker[] = [];
    for (const j of jokers) {
      if (!seen.has(j.id)) {
        seen.add(j.id);
        newlyEarned.push(j);
      }
    }
    if (newlyEarned.length > 0 && room.phase === 'PLAYING') {
      soundFX.playJokerGain();
      for (const j of newlyEarned) {
        const def = JOKER_CATALOG[j.type];
        if (def) {
          onNotify(`Neuer Joker: ${def.label} – ${def.shortHint}!`, 'success');
        }
      }
    }
  }, [room.code, room.phase, room.myJokers, onNotify]);

  // Close target picker if the selected double_turn joker was consumed or match paused
  useEffect(() => {
    if (!selectedDoubleTurnJokerId) return;
    const stillOwned = (room.myJokers ?? []).some((j) => j.id === selectedDoubleTurnJokerId);
    if (!stillOwned || room.phase !== 'PLAYING') {
      setSelectedDoubleTurnJokerId(null);
    }
  }, [selectedDoubleTurnJokerId, room.myJokers, room.phase]);

  const syncedNow = nowMs + serverOffsetMs;
  const activeEndsAt = room.turnEndsAt ?? room.roundEndsAt;
  const hasActiveDeadline =
    (room.phase === 'PLAYING' && Boolean(activeEndsAt)) ||
    (room.phase === 'COUNTDOWN' && Boolean(room.countdownEndsAt));

  const remainingMs =
    room.phase === 'PLAYING' && activeEndsAt
      ? Math.max(0, activeEndsAt - syncedNow)
      : room.phase === 'PAUSED' && room.pausedRemainingMs
        ? room.pausedRemainingMs
        : room.phase === 'COUNTDOWN' && room.countdownEndsAt
          ? Math.max(0, room.countdownEndsAt - syncedNow)
          : 0;

  const isTimerAtZero = remainingMs <= 0;

  // Safeguard: never allow timer to stay frozen at 0.0s if a WS state packet was delayed
  useEffect(() => {
    if (!hasActiveDeadline || !isTimerAtZero) return;

    const initialSync = window.setTimeout(() => {
      onSendMessage({ type: 'sync_state' });
    }, 300);
    const repeatSync = window.setInterval(() => {
      onSendMessage({ type: 'sync_state' });
    }, 900);

    return () => {
      window.clearTimeout(initialSync);
      window.clearInterval(repeatSync);
    };
  }, [hasActiveDeadline, room.phase, room.turnNumber, room.currentRound, isTimerAtZero, onSendMessage]);

  const remainingSec = Math.ceil(remainingMs / 1000);
  const remainingFormatted = (remainingMs / 1000).toFixed(1);

  useEffect(() => {
    if (room.phase !== 'PLAYING') return;
    if (remainingSec <= 3 && remainingSec >= 1 && lastTickSecRef.current !== remainingSec) {
      lastTickSecRef.current = remainingSec;
      soundFX.playTick();
    }
  }, [remainingSec, room.phase]);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedCode(true);
      onNotify(`Code ${room.code} kopiert!`, 'success');
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {}
  };

  const copyInviteLink = async () => {
    const url = `${window.location.origin}/?room=${room.code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      onNotify('Einladungslink kopiert!', 'success');
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      onNotify(url, 'info');
    }
  };

  const emitTypingPreview = (rawText: string) => {
    if (!isMyTurn || room.phase !== 'PLAYING') return;
    const text = rawText.slice(0, 48);
    if (text === typingLastSentTextRef.current && typingPendingTextRef.current === null) return;
    const intervalMs = transport === 'http' ? 380 : 90;
    const now = Date.now();
    const elapsed = now - typingLastSentAtRef.current;

    const flush = (val: string) => {
      typingThrottleTimerRef.current = null;
      typingPendingTextRef.current = null;
      if (val === typingLastSentTextRef.current) return;
      typingLastSentAtRef.current = Date.now();
      typingLastSentTextRef.current = val;
      onSendMessage({ type: 'typing_preview', text: val });
    };

    if (elapsed >= intervalMs && typingThrottleTimerRef.current === null) {
      flush(text);
    } else {
      typingPendingTextRef.current = text;
      if (typingThrottleTimerRef.current === null) {
        const delay = Math.max(20, intervalMs - elapsed);
        typingThrottleTimerRef.current = window.setTimeout(() => {
          const pending = typingPendingTextRef.current;
          if (pending !== null) flush(pending);
        }, delay);
      }
    }
  };

  const handleSubmitWord = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = wordInput.replace(/\s+/g, ' ').trim();
    if (!clean || !isMyTurn) return;

    const minLen = room.settings.minWordLength || 2;
    const maxLen = room.settings.maxWordLength || 48;
    if (clean.length < minLen) {
      triggerInputShake();
      soundFX.playRejected();
      setLocalRejection(`Zu kurz (mind. ${minLen} Zeichen).`);
      inputRef.current?.focus();
      return;
    }
    if (clean.length > maxLen) {
      triggerInputShake();
      soundFX.playRejected();
      setLocalRejection(`Zu lang (max. ${maxLen} Zeichen).`);
      inputRef.current?.focus();
      return;
    }
    const cleanLower = clean.toLowerCase();
    if (
      room.usedWordsInRound.some(
        (w) => w.word.replace(/\s+/g, ' ').trim().toLowerCase() === cleanLower
      )
    ) {
      triggerInputShake();
      soundFX.playRejected();
      setLocalRejection(`„${clean}“ wurde schon genannt!`);
      setWordInput('');
      inputRef.current?.focus();
      return;
    }

    cancelTypingThrottle();
    if (typingLastSentTextRef.current !== '') {
      typingLastSentTextRef.current = '';
      typingLastSentAtRef.current = Date.now();
      // Skip redundant clear POST in HTTP mode to avoid CAS conflict with submit_word
      if (transport !== 'http') {
        onSendMessage({ type: 'typing_preview', text: '' });
      }
    }

    const sent = onSendMessage({ type: 'submit_word', word: clean });
    if (!sent) {
      triggerInputShake();
      soundFX.playRejected();
      setLocalRejection('Verbindung kurz weg – bitte nochmal senden.');
      inputRef.current?.focus();
      return;
    }

    setLocalRejection(null);
    setPendingWord(clean);
    if (pendingWordTimerRef.current !== null) window.clearTimeout(pendingWordTimerRef.current);
    pendingWordTimerRef.current = window.setTimeout(() => {
      pendingWordTimerRef.current = null;
      setPendingWord(null);
    }, 3200);
    setWordInput('');
    inputRef.current?.focus();
  };

  const eligibleDoubleTurnTargets = room.players.filter(
    (p) =>
      p.id !== room.myPlayerId &&
      !p.eliminated &&
      !p.isSafeThisRound &&
      (p.extraTurnsOwed ?? 0) < 1
  );

  const getJokerDisabledReason = (joker: PlayerJoker): string | null => {
    if (room.phase !== 'PLAYING') return 'Pausiert';
    const def = JOKER_CATALOG[joker.type];
    if (!def) return 'Unbekannt';
    if (def.requiresOwnTurn && !isMyTurn) return 'In deinem Zug';
    if (joker.type === 'safe_round' && me?.isSafeThisRound) return 'Schon sicher';
    if (joker.type === 'extra_life' && (me?.lives ?? 0) >= MAX_PLAYER_LIVES) return 'Max. Leben';
    if (joker.type === 'double_points' && me?.doublePointsActive) return 'Aktiv';
    if (joker.type === 'double_turn' && eligibleDoubleTurnTargets.length === 0) return 'Kein Ziel';
    return null;
  };

  const handleJokerClick = (joker: PlayerJoker) => {
    if (getJokerDisabledReason(joker)) return;
    if (joker.type === 'double_turn') {
      if (eligibleDoubleTurnTargets.length === 1) {
        setSelectedDoubleTurnJokerId(null);
        onSendMessage({
          type: 'use_joker',
          jokerId: joker.id,
          targetPlayerId: eligibleDoubleTurnTargets[0].id,
        });
        if (isMyTurn) inputRef.current?.focus();
      } else {
        setSelectedDoubleTurnJokerId((prev) => (prev === joker.id ? null : joker.id));
      }
      return;
    }
    setSelectedDoubleTurnJokerId(null);
    onSendMessage({ type: 'use_joker', jokerId: joker.id });
    if (isMyTurn && joker.type !== 'skip_pass' && joker.type !== 'safe_round') {
      inputRef.current?.focus();
    }
  };

  const handleConfirmDoubleTurnTarget = (targetPlayerId: string) => {
    if (!selectedDoubleTurnJokerId) return;
    const jokerId = selectedDoubleTurnJokerId;
    setSelectedDoubleTurnJokerId(null);
    onSendMessage({ type: 'use_joker', jokerId, targetPlayerId });
    if (isMyTurn) inputRef.current?.focus();
  };

  const handleNameSave = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = nameEdit.trim();
    if (!clean) return;
    onUpdateName(clean);
    onSendMessage({ type: 'update_name', name: clean });
  };

  const handleUpdateSettings = (patch: Partial<RoomSettings>) => {
    onSendMessage({ type: 'update_settings', settings: patch });
  };

  const sortedPlayers = [...room.players].sort((a, b) => {
    if (room.phase === 'GAME_OVER' && room.gameWinner) {
      if (a.id === room.gameWinner.id) return -1;
      if (b.id === room.gameWinner.id) return 1;
    }
    if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
    if (b.depthMeters !== a.depthMeters) return b.depthMeters - a.depthMeters;
    return b.score - a.score;
  });

  const turnDurationMs = room.turnDurationMs ?? (room.settings.turnDurationSec || 8) * 1000;
  const progressPct =
    room.phase === 'PLAYING'
      ? Math.min(100, Math.max(0, (remainingMs / turnDurationMs) * 100))
      : room.phase === 'PAUSED' && room.pausedRemainingMs
        ? Math.min(100, Math.max(0, (room.pausedRemainingMs / turnDurationMs) * 100))
        : 0;

  // ========================== LOBBY VIEW ==========================
  if (room.phase === 'LOBBY') {
    const unreadyPlayers = room.players.filter((p) => !p.isHost && !p.isReady);
    const readyCount = room.players.length - unreadyPlayers.length;
    const canHostStart = unreadyPlayers.length === 0;

    return (
      <div className="max-w-6xl mx-auto w-full flex flex-col gap-6">
        {/* Compact Neon Lobby Header */}
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-[#0B1022]/90 border border-slate-800/90 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
        >
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
              <span>{room.settings.isPublic ? 'Öffentlich' : 'Privat'}</span>
              <span>·</span>
              <span className="font-mono tabular-nums">
                {room.players.length}/{room.settings.maxPlayers} Spieler
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums">{room.settings.turnDurationSec}s Zug</span>
              <span>·</span>
              <span className="font-mono tabular-nums">{room.settings.startingLives} ❤️</span>
              {targetDepthMeters > 0 && (
                <>
                  <span>·</span>
                  <span className="font-mono tabular-nums text-amber-300/90">
                    Ziel {targetDepthMeters.toLocaleString('de-DE')} m
                  </span>
                </>
              )}
              <span>·</span>
              <span>Joker {jokersEnabled ? 'an' : 'aus'}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-50">
              Lobby{' '}
              <span className="font-mono tracking-widest text-[#00F5D4]">{room.code}</span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={copyCode}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#070B18] border border-slate-700 hover:border-[#00F5D4]/60 text-xs font-semibold text-slate-100 transition-colors"
            >
              {copiedCode ? (
                <Check className="w-3.5 h-3.5 text-[#00F5D4]" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-slate-400" />
              )}
              <span>Code</span>
            </button>

            <button
              type="button"
              onClick={copyInviteLink}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#070B18] border border-slate-700 hover:border-[#00F5D4]/60 text-xs font-semibold text-slate-100 transition-colors"
            >
              {copiedLink ? (
                <Check className="w-3.5 h-3.5 text-[#00F5D4]" />
              ) : (
                <Link2 className="w-3.5 h-3.5 text-[#00F5D4]" />
              )}
              <span>Link teilen</span>
            </button>

            <button
              type="button"
              onClick={onLeaveRoom}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800/80 hover:bg-[#FF2A85]/20 hover:text-rose-200 text-xs font-semibold text-slate-300 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Verlassen</span>
            </button>
          </div>
        </motion.div>

        {/* Host sees Players + Settings; Guests see centered Players Lobby ONLY */}
        <div
          className={
            isHost
              ? 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-start'
              : 'max-w-2xl mx-auto w-full'
          }
        >
          <div className={isHost ? 'lg:col-span-5 flex flex-col gap-5' : 'flex flex-col gap-5'}>
            <div className="bg-[#0B1022]/90 border border-slate-800/90 rounded-2xl p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#00F5D4]" />
                  <h2 className="text-base font-bold text-slate-100">Spieler</h2>
                </div>
                <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-400">
                  <span className={canHostStart ? 'text-[#00F5D4] font-semibold' : 'text-amber-300'}>
                    {readyCount}/{room.players.length} bereit
                  </span>
                  <span className="text-slate-600">·</span>
                  <span>
                    {room.players.length}/{room.settings.maxPlayers}
                  </span>
                </div>
              </div>

              <form onSubmit={handleNameSave} className="flex gap-2">
                <input
                  type="text"
                  value={nameEdit}
                  maxLength={22}
                  onChange={(e) => setNameEdit(e.target.value)}
                  placeholder="Dein Name"
                  className="flex-1 min-w-0 rounded-xl bg-[#070B18] border border-slate-800 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-[#00F5D4]"
                />
                <button
                  type="submit"
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
                >
                  OK
                </button>
              </form>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
                <AnimatePresence>
                  {room.players.map((p) => (
                    <motion.div
                      key={p.id}
                      layout
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#070B18] border border-slate-800/90"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{
                            backgroundColor: p.color,
                            boxShadow: `0 0 10px ${p.color}`,
                          }}
                        />
                        <span className="text-sm font-semibold text-slate-100 truncate">
                          {p.name}
                          {p.id === room.myPlayerId && (
                            <span className="text-xs text-slate-400 ml-1">(Du)</span>
                          )}
                        </span>
                        {p.isHost && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-xs font-semibold ${
                            !p.connected
                              ? 'text-amber-400'
                              : p.isHost || p.isReady
                                ? 'text-[#00F5D4]'
                                : 'text-slate-500'
                          }`}
                        >
                          {!p.connected
                            ? 'Offline'
                            : p.isHost
                              ? 'Host'
                              : p.isReady
                                ? 'Bereit'
                                : 'Wartet'}
                        </span>
                        {isHost && p.id !== room.myPlayerId && (
                          <button
                            type="button"
                            onClick={() =>
                              onSendMessage({ type: 'kick_player', targetPlayerId: p.id })
                            }
                            className="p-1 text-slate-500 hover:text-[#FF2A85]"
                          >
                            <UserX className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>

              <div className="pt-2">
                {isHost ? (
                  <div className="flex flex-col gap-2">
                    <motion.button
                      whileHover={canHostStart ? { scale: 1.01 } : undefined}
                      whileTap={canHostStart ? { scale: 0.98 } : undefined}
                      type="button"
                      disabled={!canHostStart}
                      onClick={() => onSendMessage({ type: 'start_game' })}
                      className={`w-full py-3.5 px-4 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00F5D4] ${
                        canHostStart
                          ? 'bg-gradient-to-r from-[#00F5D4] to-cyan-400 text-slate-950 shadow-lg shadow-cyan-500/20'
                          : 'bg-slate-800/90 text-slate-400 border border-slate-700 cursor-not-allowed'
                      }`}
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>
                        {canHostStart
                          ? 'Spiel starten'
                          : `Warte auf Bereit (${readyCount}/${room.players.length})`}
                      </span>
                    </motion.button>
                    {!canHostStart && (
                      <p className="text-xs text-amber-300/90 text-center">
                        Noch nicht bereit:{' '}
                        {unreadyPlayers
                          .slice(0, 3)
                          .map((p) => p.name)
                          .join(', ')}
                        {unreadyPlayers.length > 3 ? ` +${unreadyPlayers.length - 3}` : ''}
                      </p>
                    )}
                  </div>
                ) : (
                  <motion.button
                    whileHover={{ scale: 1.01 }}
                    whileTap={{ scale: 0.98 }}
                    type="button"
                    onClick={() => onSendMessage({ type: 'toggle_ready' })}
                    className={`w-full py-3.5 px-4 rounded-xl font-bold text-sm border transition-all ${
                      me?.isReady
                        ? 'bg-[#00F5D4]/20 text-[#00F5D4] border-[#00F5D4]/50'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700'
                    }`}
                  >
                    {me?.isReady ? 'Bereit!' : 'Bereit melden'}
                  </motion.button>
                )}
              </div>
            </div>
          </div>

          {/* ONLY the Host sees LobbySettingsPanel */}
          {isHost && (
            <div className="lg:col-span-7">
              <LobbySettingsPanel
                settings={room.settings}
                onUpdateSettings={handleUpdateSettings}
                onNotify={onNotify}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  // ========================== GAME OVER VIEW ==========================
  if (room.phase === 'GAME_OVER') {
    const winner = room.gameWinner ?? sortedPlayers[0];
    return (
      <div className="max-w-4xl mx-auto w-full flex flex-col gap-6">
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          className="bg-[#0B1022]/95 border border-[#00F5D4]/30 neon-card-cyan rounded-2xl p-8 flex flex-col items-center text-center gap-4"
        >
          <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center">
            <Trophy className="w-8 h-8 text-amber-300" />
          </div>
          <div>
            <span className="text-xs font-semibold text-[#00F5D4]">
              Spiel beendet · {room.turnNumber} Züge
            </span>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-50 mt-1">
              {winner ? `${winner.name} gewinnt!` : 'Runde beendet'}
            </h1>
            {room.winReason === 'depth_reached' && targetDepthMeters > 0 && (
              <p className="text-xs font-semibold text-amber-300 mt-1.5">
                Ziel von {targetDepthMeters.toLocaleString('de-DE')} m erreicht!
              </p>
            )}
            {room.winReason === 'last_standing' && (
              <p className="text-xs font-semibold text-amber-300 mt-1.5">Als Letztes übrig!</p>
            )}
            {winner && (
              <p className="text-sm font-mono tabular-nums text-slate-300 mt-1">
                {winner.depthMeters.toLocaleString('de-DE')} m · {winner.score} Pkt
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {isHost ? (
              <motion.button
                whileTap={{ scale: 0.97 }}
                type="button"
                onClick={() => onSendMessage({ type: 'restart_lobby' })}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#00F5D4] hover:bg-cyan-300 text-slate-950 font-extrabold text-sm"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Neue Runde</span>
              </motion.button>
            ) : (
              <span className="text-xs text-slate-400">Warte auf Host...</span>
            )}
            <button
              type="button"
              onClick={onLeaveRoom}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-semibold"
            >
              <LogOut className="w-4 h-4" />
              <span>Verlassen</span>
            </button>
          </div>
        </motion.div>

        <DepthVisualizer
          players={room.players}
          myPlayerId={room.myPlayerId}
          totalRounds={room.settings.totalRounds}
          targetDepthMeters={targetDepthMeters}
        />

        <div className="bg-[#0B1022]/90 border border-slate-800 rounded-2xl p-5 overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs text-slate-400">
                <th className="py-2 pr-3">#</th>
                <th className="py-2 pr-3">Spieler</th>
                <th className="py-2 pr-3 text-right">Tiefe</th>
                <th className="py-2 pr-3 text-right">Leben</th>
                <th className="py-2 pr-3 text-right">Wörter</th>
                <th className="py-2">Top-Wort</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {sortedPlayers.map((p, idx) => (
                <tr key={p.id}>
                  <td className="py-3 pr-3 font-mono tabular-nums text-slate-400">{idx + 1}</td>
                  <td className="py-3 pr-3 font-semibold text-slate-100">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: p.color }}
                      />
                      <span>{p.name}</span>
                      {idx === 0 && <Crown className="w-3.5 h-3.5 text-amber-400" />}
                    </div>
                  </td>
                  <td className="py-3 pr-3 text-right font-mono tabular-nums text-[#00F5D4]">
                    {p.depthMeters.toLocaleString('de-DE')} m
                  </td>
                  <td className="py-3 pr-3 text-right font-mono tabular-nums text-[#FF2A85]">
                    {p.lives}/{p.maxLives}
                  </td>
                  <td className="py-3 pr-3 text-right font-mono tabular-nums text-slate-300">
                    {p.correctWordsTotal}
                  </td>
                  <td className="py-3 text-slate-200">
                    {p.bestSingleWord ? `${p.bestSingleWord.word} (${p.bestSingleWord.points})` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // ========================== ACTIVE TURN-BASED ARENA ==========================
  const isFinalCheck = room.roundStage === 'FINAL_CHECK';
  const ringRadius = 30;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progressPct / 100);
  const timerColor =
    room.phase === 'PAUSED'
      ? '#FFB703'
      : remainingMs <= 2500
        ? '#FF2A85'
        : remainingMs <= 4500
          ? '#FFB703'
          : '#00F5D4';

  const typedChars = Array.from(wordInput.slice(0, 42));
  const minLenRequired = room.settings.minWordLength || 2;
  const trimmedLen = wordInput.replace(/\s+/g, ' ').trim().length;

  const activePreviewText =
    room.phase === 'PLAYING' && room.activePlayerId
      ? liveTypingPreview &&
        liveTypingPreview.playerId === room.activePlayerId &&
        liveTypingPreview.turnNumber === room.turnNumber
        ? liveTypingPreview.text
        : room.typingPreview &&
            room.typingPreview.playerId === room.activePlayerId &&
            room.typingPreview.turnNumber === room.turnNumber
          ? room.typingPreview.text
          : ''
      : '';

  return (
    <div className="max-w-6xl mx-auto w-full flex flex-col gap-4 sm:gap-5">
      {/* Compact Arcade HUD */}
      <div className="bg-[#0B1022]/90 border border-slate-800/90 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm font-semibold">
          <span className="px-2.5 py-1 rounded-lg bg-[#00F5D4]/10 border border-[#00F5D4]/30 text-[#00F5D4] font-mono tabular-nums">
            Frage {room.currentRound}/{room.settings.totalRounds}
          </span>
          <span className="text-slate-300 font-mono tabular-nums">Zug #{room.turnNumber}</span>
          {room.currentPrompt && (
            <>
              <span className="text-slate-600 hidden sm:inline">·</span>
              <span className="text-slate-400 hidden sm:inline">
                {room.currentPrompt.categoryLabel}
              </span>
            </>
          )}
          {targetDepthMeters > 0 && (
            <>
              <span className="text-slate-600">·</span>
              <span className="text-amber-300/90 font-mono tabular-nums text-xs">
                Ziel {targetDepthMeters.toLocaleString('de-DE')} m
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {(room.phase === 'PLAYING' || room.phase === 'PAUSED') && (
            <div className="flex items-center gap-1.5 font-mono tabular-nums text-base sm:text-lg font-extrabold px-2.5 py-1 rounded-xl bg-[#070B18] border border-slate-800">
              <Clock
                className="w-4 h-4"
                style={{ color: timerColor }}
              />
              <span style={{ color: timerColor }}>
                {room.phase === 'PAUSED' ? 'PAUSE' : `${remainingFormatted}s`}
              </span>
            </div>
          )}

          {isHost && (
            <div className="flex items-center gap-1">
              {room.phase === 'PLAYING' && (
                <button
                  type="button"
                  onClick={() => onSendMessage({ type: 'pause_game' })}
                  title="Pause"
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
                >
                  <Pause className="w-3.5 h-3.5" />
                </button>
              )}
              {room.phase === 'PAUSED' && (
                <button
                  type="button"
                  onClick={() => onSendMessage({ type: 'resume_game' })}
                  title="Weiter"
                  className="p-2 rounded-xl bg-[#00F5D4]/20 text-[#00F5D4] transition-colors"
                >
                  <Play className="w-3.5 h-3.5" />
                </button>
              )}
              {(room.phase === 'PLAYING' || room.phase === 'PAUSED') && (
                <button
                  type="button"
                  onClick={() => onSendMessage({ type: 'end_round_early' })}
                  title="Nächste Frage"
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onSendMessage({ type: 'end_game' })}
                title="Beenden"
                className="p-2 rounded-xl bg-slate-800 hover:bg-[#FF2A85]/20 hover:text-rose-300 text-slate-300 transition-colors"
              >
                <Square className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onLeaveRoom}
            title="Verlassen"
            className="p-2 rounded-xl bg-slate-800/70 hover:bg-slate-700 text-slate-400 hover:text-slate-100 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Interactive Player Turn Cards Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {room.players.map((p: PlayerInfo) => {
          const isTurn = room.phase === 'PLAYING' && room.activePlayerId === p.id;
          const isMe = p.id === room.myPlayerId;
          const needsFinalCheck = isFinalCheck && room.finalCheckPendingIds.includes(p.id);
          return (
            <motion.div
              key={p.id}
              layout
              animate={{
                scale: isTurn ? 1.03 : 1,
                opacity: p.eliminated ? 0.42 : 1,
              }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              className={`relative rounded-2xl p-3.5 border transition-colors overflow-hidden ${
                isTurn
                  ? isFinalCheck
                    ? 'bg-[#1D1510] border-amber-400 shadow-[0_0_24px_rgba(255,183,3,0.22)]'
                    : isMe
                      ? 'bg-[#0C1D2E] border-[#00F5D4] neon-card-cyan'
                      : 'bg-[#17112B] border-[#FF2A85] neon-card-magenta'
                  : needsFinalCheck
                    ? 'bg-[#141118] border-amber-500/40'
                    : 'bg-[#0B1022]/85 border-slate-800/90'
              }`}
            >
              {/* Active turn animated progress strip */}
              {isTurn && (
                <div className="absolute inset-x-0 top-0 h-1 bg-slate-900">
                  <div
                    className="h-full transition-[width] duration-75 ease-linear"
                    style={{ width: `${progressPct}%`, backgroundColor: timerColor }}
                  />
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{
                      backgroundColor: p.color,
                      boxShadow: isTurn ? `0 0 12px ${p.color}` : 'none',
                    }}
                  />
                  <span className="text-sm font-bold text-slate-100 truncate">
                    {p.name}
                    {isMe && <span className="text-[11px] text-slate-400 ml-1">(Du)</span>}
                  </span>
                </div>
                <span className="text-xs font-mono tabular-nums font-bold text-[#00F5D4] shrink-0">
                  {p.depthMeters.toLocaleString('de-DE')} m
                </span>
              </div>

              {/* Hearts + Streak + Status */}
              <div className="flex items-center justify-between gap-2 mt-2.5">
                <div className="flex items-center gap-1">
                  {Array.from({ length: p.maxLives }).map((_, i) => (
                    <motion.span
                      key={i}
                      animate={{ scale: i < p.lives ? 1 : 0.72 }}
                      transition={{ type: 'spring', stiffness: 400, damping: 20 }}
                      className={i < p.lives ? 'text-[#FF2A85]' : 'text-slate-700'}
                    >
                      <Heart className={`w-3.5 h-3.5 ${i < p.lives ? 'fill-current' : ''}`} />
                    </motion.span>
                  ))}
                  {p.streak >= 2 && !p.eliminated && (
                    <span className="ml-1 inline-flex items-center gap-0.5 text-[10px] font-extrabold text-amber-300 font-mono tabular-nums">
                      <Flame className="w-3 h-3 fill-amber-400 text-amber-400" />
                      {p.streak}×
                    </span>
                  )}
                </div>

                {p.eliminated ? (
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                    <Skull className="w-3 h-3" /> Raus
                  </span>
                ) : isTurn ? (
                  <span
                    className={`text-[11px] font-extrabold tracking-wide ${
                      isFinalCheck
                        ? 'text-amber-300'
                        : isMe
                          ? 'text-[#00F5D4]'
                          : 'text-[#FF2A85]'
                    }`}
                  >
                    {isMe
                      ? isFinalCheck
                        ? 'ZIEH NACH!'
                        : 'DU BIST DRAN!'
                      : isFinalCheck
                        ? 'MUSS NACHZIEHEN'
                        : 'TIPPT...'}
                  </span>
                ) : needsFinalCheck ? (
                  <span className="text-[11px] font-bold text-amber-400">Zieht nach</span>
                ) : p.lastWord ? (
                  <span className="text-[11px] text-slate-400 truncate max-w-[96px]">
                    {p.lastWord.word}
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-500">Wartet</span>
                )}
              </div>

              {isTurn && !isMe && activePreviewText.trim().length > 0 && (
                <div className="mt-2 px-2.5 py-1 rounded-xl bg-[#0F1B33] border border-slate-700/80 flex items-center gap-1.5 text-[11px] text-slate-200 min-w-0">
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: p.color }}
                  />
                  <span className="truncate font-mono">{activePreviewText}</span>
                </div>
              )}

              {!p.eliminated &&
                (p.isSafeThisRound ||
                  p.extraTurnsOwed > 0 ||
                  p.doublePointsActive ||
                  (jokersEnabled && p.jokerCount > 0)) && (
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-2 pt-2 border-t border-slate-800/70 text-[10px] font-semibold">
                    {p.isSafeThisRound && (
                      <span className="inline-flex items-center gap-1 text-emerald-300">
                        <ShieldCheck className="w-3 h-3 shrink-0" />
                        Sicher
                      </span>
                    )}
                    {p.extraTurnsOwed > 0 && (
                      <span className="inline-flex items-center gap-1 text-violet-300">
                        <Repeat2 className="w-3 h-3 shrink-0" />
                        2× dran
                      </span>
                    )}
                    {p.doublePointsActive && (
                      <span className="inline-flex items-center gap-1 text-amber-300">
                        <Zap className="w-3 h-3 shrink-0" />
                        2× Tiefe
                      </span>
                    )}
                    {jokersEnabled && p.jokerCount > 0 && (
                      <span
                        className="inline-flex items-center gap-1 text-slate-400 font-mono tabular-nums ml-auto"
                        title={`${p.jokerCount} Joker`}
                      >
                        <Sparkles className="w-3 h-3 text-violet-300/80 shrink-0" />
                        {p.jokerCount}
                      </span>
                    )}
                  </div>
                )}
            </motion.div>
          );
        })}
      </div>

      {/* Center Interactive Arcade Stage */}
      {room.phase === 'COUNTDOWN' ? (
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="bg-[#0B1022]/90 border border-[#00F5D4]/30 neon-card-cyan rounded-3xl p-12 flex flex-col items-center justify-center text-center gap-2"
        >
          <span className="text-xs font-bold tracking-widest text-[#00F5D4]">GLEICH GEHT’S LOS</span>
          <motion.div
            key={remainingSec}
            initial={{ scale: 1.35, opacity: 0.4 }}
            animate={{ scale: 1, opacity: 1 }}
            className="text-7xl font-extrabold font-mono tabular-nums text-slate-50"
          >
            {Math.max(1, remainingSec)}
          </motion.div>
        </motion.div>
      ) : (
        room.currentPrompt && (
          <motion.div
            layout
            className={`relative rounded-3xl p-5 sm:p-8 flex flex-col gap-5 overflow-hidden border transition-colors ${
              isFinalCheck
                ? 'bg-gradient-to-b from-[#17110C] to-[#0B1022] border-amber-400/60 shadow-[0_0_40px_rgba(255,183,3,0.14)]'
                : isMyTurn
                  ? 'bg-gradient-to-b from-[#091827] to-[#0B1022] border-[#00F5D4]/55 shadow-[0_0_40px_rgba(0,245,212,0.12)]'
                  : 'bg-[#0B1022]/95 border-slate-800'
            }`}
          >
            {/* Final-Check ("Nachziehen") Urgent Banner */}
            <AnimatePresence>
              {isFinalCheck && (
                <motion.div
                  initial={{ opacity: 0, y: -12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  className="rounded-2xl bg-amber-500/15 border border-amber-400/50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-amber-200">
                    <Zap className="w-4 h-4 text-amber-300 animate-pulse shrink-0" />
                    <span>
                      LETZTE CHANCE! Gib noch ein Wort ein – sonst verlierst du auch 1 ❤️!
                    </span>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-amber-300">
                    Noch {room.finalCheckPendingIds.length} Spieler
                  </span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Prompt + Circular Countdown Gauge */}
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col gap-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="font-semibold text-slate-300">
                    {room.currentPrompt.categoryLabel}
                  </span>
                  {room.settings.umlautPolicy !== 'erlaubt' && (
                    <>
                      <span>·</span>
                      <span className="text-amber-300 font-semibold">
                        {room.settings.umlautPolicy === 'verboten'
                          ? 'Ohne ä/ö/ü/ß'
                          : 'Umlaut/ß Pflicht'}
                      </span>
                    </>
                  )}
                </div>

                <motion.h1
                  key={room.currentPrompt.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="text-2xl sm:text-4xl font-extrabold text-slate-50 leading-tight text-balance"
                >
                  {room.currentPrompt.promptText}
                </motion.h1>

                <p className="text-xs sm:text-sm text-slate-400">
                  {room.currentPrompt.constraintHint}
                </p>
              </div>

              {/* SVG Circular Countdown Ring */}
              {(room.phase === 'PLAYING' || room.phase === 'PAUSED') && (
                <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
                  <svg className="w-20 h-20 -rotate-90" viewBox="0 0 72 72">
                    <circle
                      cx="36"
                      cy="36"
                      r={ringRadius}
                      fill="none"
                      stroke="rgba(148,163,184,0.16)"
                      strokeWidth="5.5"
                    />
                    <circle
                      cx="36"
                      cy="36"
                      r={ringRadius}
                      fill="none"
                      stroke={timerColor}
                      strokeWidth="5.5"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                      style={{
                        transition: 'stroke-dashoffset 75ms linear, stroke 150ms ease',
                        filter: `drop-shadow(0 0 6px ${timerColor})`,
                      }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center font-mono tabular-nums">
                    <span
                      className="text-base font-extrabold leading-none"
                      style={{ color: timerColor }}
                    >
                      {room.phase === 'PAUSED' ? 'II' : remainingFormatted}
                    </span>
                    <span className="text-[9px] text-slate-400 mt-0.5">
                      {room.phase === 'PAUSED' ? 'PAUSE' : 'SEK'}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Floating Turn Event / Auto-Correct Feedback */}
            <AnimatePresence mode="wait">
              {room.lastTurnEvent && (
                <motion.div
                  key={room.lastTurnEvent.id}
                  initial={{ opacity: 0, y: -10, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0 }}
                  className={`self-start inline-flex flex-wrap items-center gap-2 text-xs font-bold px-3.5 py-1.5 rounded-xl border ${
                    room.lastTurnEvent.type === 'accepted'
                      ? 'bg-[#00F5D4]/12 border-[#00F5D4]/35 text-[#00F5D4]'
                      : room.lastTurnEvent.type === 'joker_used'
                        ? 'bg-violet-500/15 border-violet-400/45 text-violet-100'
                        : 'bg-[#FF2A85]/15 border-[#FF2A85]/40 text-[#FF2A85]'
                  }`}
                >
                  {room.lastTurnEvent.type === 'accepted' ? (
                    <>
                      <Zap className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {room.lastTurnEvent.playerName}: „{room.lastTurnEvent.word}“ (+
                        {((room.lastTurnEvent.points ?? 0) * 10).toLocaleString('de-DE')} m)
                      </span>
                      {room.lastTurnEvent.wasDoubled && (
                        <span className="text-amber-300 font-extrabold">2×</span>
                      )}
                      {room.lastTurnEvent.autoCorrectedFrom && (
                        <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                          <Sparkles className="w-3 h-3" />
                          korrigiert von „{room.lastTurnEvent.autoCorrectedFrom}“
                        </span>
                      )}
                    </>
                  ) : room.lastTurnEvent.type === 'joker_used' ? (
                    <>
                      {room.lastTurnEvent.jokerType ? (
                        renderJokerIcon(room.lastTurnEvent.jokerType, 'w-3.5 h-3.5 text-violet-300 shrink-0')
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-violet-300 shrink-0" />
                      )}
                      <span>
                        {room.lastTurnEvent.message ||
                          `${room.lastTurnEvent.playerName} nutzt einen Joker!`}
                      </span>
                    </>
                  ) : (
                    <>
                      <Flame className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {room.lastTurnEvent.playerName}{' '}
                        {room.lastTurnEvent.type === 'eliminated'
                          ? 'ist ausgeschieden!'
                          : 'verliert 1 ❤️!'}
                      </span>
                    </>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Active Interactive Typing Zone */}
            {room.phase === 'PAUSED' ? (
              <div className="rounded-2xl bg-amber-500/10 border border-amber-400/30 p-4 flex items-center justify-between text-sm text-amber-200">
                <span>Spiel pausiert</span>
                {isHost && (
                  <button
                    type="button"
                    onClick={() => onSendMessage({ type: 'resume_game' })}
                    className="px-3.5 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-bold text-xs"
                  >
                    Fortsetzen
                  </button>
                )}
              </div>
            ) : me?.eliminated ? (
              <div className="rounded-2xl bg-[#FF2A85]/10 border border-[#FF2A85]/30 p-4 flex items-center gap-3 text-sm text-rose-200">
                <Skull className="w-5 h-5 text-[#FF2A85]" />
                <span>
                  {me.lives > 0
                    ? 'Du schaust diese Runde zu.'
                    : 'Keine Leben mehr – du schaust zu.'}
                </span>
              </div>
            ) : isMyTurn ? (
              <motion.form
                key="active-turn-form"
                animate={isShaking ? { x: [-10, 10, -7, 7, 0] } : { x: 0 }}
                transition={{ duration: 0.28 }}
                onSubmit={handleSubmitWord}
                className="flex flex-col gap-3"
              >
                {/* Live Glowing Arcade Letter Tiles */}
                <div className="min-h-[46px] rounded-2xl bg-[#070B18]/90 border border-slate-800/90 px-3.5 py-2 flex items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {typedChars.length === 0 ? (
                      <span className="text-xs text-slate-500">
                        Tippe los – deine Buchstaben erscheinen hier...
                      </span>
                    ) : (
                      <AnimatePresence initial={false}>
                        {typedChars.map((ch, idx) =>
                          ch === ' ' ? (
                            <motion.span
                              key={`${idx}-space`}
                              className="w-2.5 h-8 inline-block shrink-0"
                              aria-hidden="true"
                            />
                          ) : (
                            <motion.span
                              key={`${idx}-${ch}`}
                              initial={{ scale: 0.5, y: 6, opacity: 0 }}
                              animate={{ scale: 1, y: 0, opacity: 1 }}
                              transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                              className={`inline-flex items-center justify-center min-w-[26px] h-8 px-1.5 rounded-lg font-mono text-sm font-extrabold border ${
                                isFinalCheck
                                  ? 'bg-amber-400/15 border-amber-400/60 text-amber-200 shadow-[0_0_10px_rgba(255,183,3,0.2)]'
                                  : 'bg-[#00F5D4]/15 border-[#00F5D4]/60 text-[#00F5D4] shadow-[0_0_10px_rgba(0,245,212,0.2)]'
                              }`}
                            >
                              {ch.toUpperCase()}
                            </motion.span>
                          )
                        )}
                      </AnimatePresence>
                    )}
                  </div>

                  {/* Live preview hint + Length indicator */}
                  <div className="flex items-center gap-2.5 shrink-0 text-[11px]">
                    <span className="hidden sm:inline text-slate-500">
                      Live in deiner Gedankenblase
                    </span>
                    <div className="flex items-center gap-1.5 font-mono tabular-nums">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          trimmedLen >= minLenRequired ? 'bg-[#00F5D4]' : 'bg-slate-600'
                        }`}
                      />
                      <span className="text-slate-400">
                        {trimmedLen}/{minLenRequired}+
                      </span>
                    </div>
                  </div>
                </div>

                <div
                  className={`flex gap-2.5 rounded-2xl ${
                    isFinalCheck ? '' : 'neon-input-glow'
                  }`}
                >
                  <input
                    ref={inputRef}
                    type="text"
                    value={wordInput}
                    onChange={(e) => {
                      const next = e.target.value;
                      if (localRejection) setLocalRejection(null);
                      setWordInput(next);
                      emitTypingPreview(next);
                    }}
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder={
                      isFinalCheck
                        ? 'Letzte Chance! Begriff + Enter...'
                        : 'Wort oder Begriff + Enter...'
                    }
                    className={`flex-1 min-w-0 rounded-2xl bg-[#070B18] border-2 px-4 py-4 text-lg sm:text-xl font-semibold text-slate-50 placeholder:text-slate-500 focus:outline-none ${
                      isFinalCheck
                        ? 'border-amber-400/80 focus:border-amber-300'
                        : 'border-[#00F5D4]/75 focus:border-[#00F5D4]'
                    }`}
                  />
                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.94 }}
                    type="submit"
                    className={`px-5 sm:px-6 py-4 rounded-2xl font-extrabold text-sm flex items-center gap-2 shrink-0 ${
                      isFinalCheck
                        ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                        : 'bg-[#00F5D4] hover:bg-cyan-300 text-slate-950'
                    }`}
                  >
                    <Send className="w-4 h-4" />
                    <span className="hidden sm:inline">Enter</span>
                  </motion.button>
                </div>

                {localRejection ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#FF2A85] font-semibold">
                    <span>{localRejection} (Weiter tippen!)</span>
                  </div>
                ) : pendingWord ? (
                  <div className="flex items-center gap-1.5 text-xs text-cyan-300/90 font-semibold">
                    <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none shrink-0" />
                    <span>Prüfe „{pendingWord}“...</span>
                  </div>
                ) : (
                  lastWordFeedback &&
                  !lastWordFeedback.accepted && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#FF2A85] font-semibold">
                      <span>{lastWordFeedback.reason} (Weiter tippen!)</span>
                      {lastWordFeedback.suggestion && (
                        <button
                          type="button"
                          onClick={() => {
                            const suggestion = lastWordFeedback.suggestion ?? '';
                            setLocalRejection(null);
                            setWordInput(suggestion);
                            emitTypingPreview(suggestion);
                            inputRef.current?.focus();
                          }}
                          className="text-[#00F5D4] hover:underline"
                        >
                          Meintest du „{lastWordFeedback.suggestion}“?
                        </button>
                      )}
                    </div>
                  )
                )}
              </motion.form>
            ) : (
              /* Live Thought Bubble ("Gedankenblase") while another player types */
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3 px-0.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: activePlayer?.color || '#FF2A85' }}
                    />
                    <span>
                      {activePlayer
                        ? isFinalCheck
                          ? `${activePlayer.name} muss noch nachziehen`
                          : activePreviewText.trim().length > 0
                            ? `${activePlayer.name} tippt...`
                            : `${activePlayer.name} überlegt...`
                        : 'Nächster Zug...'}
                    </span>
                  </div>
                  <span className="text-xs font-mono tabular-nums font-bold text-slate-400">
                    {remainingFormatted}s
                  </span>
                </div>

                <div className="flex items-end gap-2 sm:gap-3.5">
                  <div
                    className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-[#0E172E] border-2 flex items-center justify-center font-display font-extrabold text-base sm:text-lg text-slate-50 shrink-0"
                    style={{
                      borderColor: activePlayer?.color || '#FF2A85',
                      boxShadow: `0 0 18px -4px ${activePlayer?.color || '#FF2A85'}80`,
                    }}
                    aria-hidden="true"
                  >
                    {(activePlayer?.name || '?').slice(0, 1).toUpperCase()}
                  </div>

                  <div className="flex items-end gap-1 sm:gap-1.5 pb-1.5 shrink-0" aria-hidden="true">
                    <span className="w-2 h-2 rounded-full bg-[#101A33] border border-slate-500/80 animate-thought-bob" />
                    <span className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-[#101A33] border border-slate-500/80 mb-1 animate-thought-bob-delayed-1" />
                    <span className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-[#101A33] border border-slate-500/80 mb-2 animate-thought-bob-delayed-2" />
                  </div>

                  <div
                    className="flex-1 min-w-0 min-h-[58px] rounded-[28px] rounded-bl-[10px] bg-[#101A33] border-2 px-4 sm:px-5 py-3 flex items-center shadow-[0_12px_28px_-14px_rgba(0,0,0,0.75)]"
                    style={{
                      borderColor: activePlayer?.color
                        ? `${activePlayer.color}88`
                        : 'rgba(255,42,133,0.55)',
                    }}
                    aria-live="polite"
                    aria-label={
                      activePlayer ? `Gedankenblase von ${activePlayer.name}` : 'Gedankenblase'
                    }
                  >
                    {activePreviewText.length > 0 ? (
                      <p className="text-lg sm:text-xl font-bold text-slate-50 break-words leading-snug tracking-wide">
                        <span>{activePreviewText}</span>
                        <span
                          aria-hidden="true"
                          className="inline-block w-[2px] h-5 bg-[#00F5D4] ml-0.5 align-middle animate-cursor-blink"
                        />
                      </p>
                    ) : (
                      <p className="text-sm sm:text-base italic text-slate-400">
                        {(activePlayer?.wrongAttemptsThisRound ?? 0) > 0
                          ? 'hmm, nochmal überlegen...'
                          : 'grübelt noch...'}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Interactive Joker Bar */}
            {jokersEnabled &&
              (room.phase === 'PLAYING' || room.phase === 'PAUSED') &&
              !me?.eliminated && (
                <div className="pt-3 border-t border-slate-800/80 flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-200">
                      <Sparkles className="w-3.5 h-3.5 text-violet-300 shrink-0" />
                      <span>Deine Joker</span>
                      <span className="font-mono tabular-nums text-slate-400 font-normal">
                        {myJokers.length}/{MAX_JOKERS_PER_PLAYER}
                      </span>
                    </div>

                    {(me?.doublePointsActive ||
                      me?.isSafeThisRound ||
                      (me?.extraTurnsOwed ?? 0) > 0) && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold">
                        {me?.doublePointsActive && (
                          <span className="inline-flex items-center gap-1 text-amber-300">
                            <Zap className="w-3 h-3" />
                            2× Tiefe aktiv
                          </span>
                        )}
                        {me?.isSafeThisRound && (
                          <span className="inline-flex items-center gap-1 text-emerald-300">
                            <ShieldCheck className="w-3 h-3" />
                            Diese Frage sicher
                          </span>
                        )}
                        {(me?.extraTurnsOwed ?? 0) > 0 && (
                          <span className="inline-flex items-center gap-1 text-violet-300">
                            <Repeat2 className="w-3 h-3" />
                            Du musst 2× antworten
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {myJokers.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Noch kein Joker – erscheint zufällig nach Treffern oder verlorenen Herzen.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {myJokers.map((joker) => {
                        const def = JOKER_CATALOG[joker.type];
                        if (!def) return null;
                        const disabledReason = getJokerDisabledReason(joker);
                        const isDisabled = Boolean(disabledReason);
                        const isSelected = selectedDoubleTurnJokerId === joker.id;
                        const styles = getJokerAccentClasses(def.accent);

                        return (
                          <button
                            key={joker.id}
                            type="button"
                            disabled={isDisabled}
                            title={def.description}
                            aria-label={`${def.label}: ${disabledReason ?? def.description}`}
                            onClick={() => handleJokerClick(joker)}
                            className={`min-h-[48px] px-3.5 py-2 rounded-xl border text-left inline-flex items-center gap-2.5 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00F5D4] ${
                              isDisabled
                                ? 'bg-[#070B18] border-slate-800 text-slate-500 opacity-55 cursor-not-allowed'
                                : `${styles.button} active:scale-[0.98] cursor-pointer ${
                                    isSelected ? styles.selected : ''
                                  }`
                            }`}
                          >
                            <span className={isDisabled ? 'text-slate-600' : styles.icon}>
                              {renderJokerIcon(joker.type, 'w-4 h-4 shrink-0')}
                            </span>
                            <span className="flex flex-col leading-tight">
                              <span className="text-xs font-extrabold">{def.label}</span>
                              <span
                                className={`text-[10px] font-medium ${
                                  isDisabled ? 'text-slate-500' : styles.hint
                                }`}
                              >
                                {disabledReason ?? def.shortHint}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {selectedDoubleTurnJokerId && eligibleDoubleTurnTargets.length > 0 && (
                    <div
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') setSelectedDoubleTurnJokerId(null);
                      }}
                      className="rounded-xl bg-violet-950/40 border border-violet-400/40 px-3.5 py-2.5 flex flex-wrap items-center gap-2"
                    >
                      <span className="text-xs font-semibold text-violet-200 mr-1">
                        Wer muss 2× antworten?
                      </span>
                      {eligibleDoubleTurnTargets.map((target) => (
                        <button
                          key={target.id}
                          type="button"
                          onClick={() => handleConfirmDoubleTurnTarget(target.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1022] border border-violet-400/50 hover:bg-violet-500/25 text-xs font-bold text-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300"
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: target.color }}
                          />
                          <span>{target.name}</span>
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setSelectedDoubleTurnJokerId(null)}
                        className="ml-auto inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs text-slate-400 hover:text-slate-100 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Abbrechen</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

            {/* Used Words Tokens in Current Question */}
            {room.usedWordsInRound.length > 0 && (
              <div className="pt-3 border-t border-slate-800/80 flex flex-col gap-2">
                <span className="text-xs text-slate-400">
                  Schon genannt ({room.usedWordsInRound.length}):
                </span>
                <div className="flex flex-wrap gap-2">
                  <AnimatePresence>
                    {room.usedWordsInRound.map((entry, idx) => (
                      <motion.div
                        key={`${entry.word}-${idx}`}
                        initial={{ opacity: 0, scale: 0.78 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#070B18] border border-slate-800 text-xs"
                      >
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: entry.playerColor }}
                        />
                        <span className="font-semibold text-slate-100">{entry.word}</span>
                        <span className={`font-mono font-bold ${getTierColor(entry.tier)}`}>
                          +{entry.points}
                        </span>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              </div>
            )}
          </motion.div>
        )
      )}

      <DepthVisualizer
        players={room.players}
        myPlayerId={room.myPlayerId}
        totalRounds={room.settings.totalRounds}
        targetDepthMeters={targetDepthMeters}
      />
    </div>
  );
};

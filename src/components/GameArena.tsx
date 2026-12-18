import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  ArrowLeftRight,
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  CloudFog,
  Copy,
  Crown,
  Flame,
  Forward,
  Gift,
  Hand,
  Heart,
  HeartCrack,
  Hourglass,
  Link2,
  Loader2,
  LogOut,
  Magnet,
  Pause,
  Play,
  RefreshCw,
  Repeat2,
  RotateCcw,
  Scale,
  Send,
  ShieldCheck,
  Shuffle,
  SkipForward,
  Skull,
  Snowflake,
  Sparkles,
  Square,
  Target,
  Timer,
  Trophy,
  Undo2,
  UserPlus,
  UserX,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_LOBBY_AVATAR,
  LOBBY_BASE_AVATAR_IDS,
  TEAM_META,
  TITLE_LABELS,
  hasUnlockedAvatar,
  otherTeamId,
  safeCustomAvatarUrl,
} from '../shared/progression.ts';
import {
  JOKER_CATALOG,
  MAX_JOKERS_PER_PLAYER,
  MAX_PLAYER_LIVES,
  MIN_TEAM_PLAYERS,
  MIN_TURN_AFTER_PENALTY_MS,
  PLAYER_COLORS,
  UNLOCKABLE_AVATAR_IDS,
  type AccountPublic,
  type AvatarId,
  type ClientToServerMessage,
  type FriendSummary,
  type JokerDefinition,
  type JokerType,
  type PlayerInfo,
  type PlayerJoker,
  type RarityTier,
  type RoomSettings,
  type RoomStatePayload,
  type TeamId,
  type TypingPreviewState,
  type WordValidationResult,
} from '../shared/types.ts';
import { apiUrl } from '../utils/api.ts';
import { isSvgRewardArtId } from '../utils/rewardAssets.ts';
import { soundFX } from '../utils/sound.ts';
import { ConfettiBurst } from './ConfettiBurst.tsx';
import { DepthVisualizer } from './DepthVisualizer.tsx';
import { LobbySettingsPanel } from './LobbySettingsPanel.tsx';
import { AVATAR_ICON_MAP, AVATAR_IMAGE_MAP, AVATAR_LABELS, PlayerAvatar } from './PlayerAvatar.tsx';
import { RewardSvgBadge } from './RewardArtwork.tsx';

interface JokerPopupState {
  id: number;
  jokerType: JokerType;
  title: string;
  subtitle: string;
  accent: JokerDefinition['accent'];
  durationMs: number;
}

interface ScorePopupState {
  id: number;
  text: string;
  tier: RarityTier;
  isKrillion: boolean;
}

interface HeartBreakState {
  id: number;
  playerName: string;
  isMe: boolean;
  eliminated: boolean;
  remainingLives?: number;
}

interface GameArenaProps {
  room: RoomStatePayload;
  transport: 'detecting' | 'ws' | 'http';
  liveTypingPreview: TypingPreviewState | null;
  playerColor: string;
  playerAvatar: AvatarId | '';
  serverOffsetMs: number;
  lastWordFeedback: WordValidationResult | null;
  onSendMessage: (msg: ClientToServerMessage) => boolean;
  onUpdateName: (name: string) => void;
  onUpdateProfile: (patch: { color?: string; avatar?: AvatarId }) => void;
  onLeaveRoom: () => void;
  onNotify: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
  account?: AccountPublic | null;
  friends?: FriendSummary[];
  onInviteFriend?: (friendId: string) => void;
  onMatchFinished?: () => void;
  onSaveAccountProfile?: (patch: {
    color?: string;
    avatar?: AvatarId;
    useCustomAvatar?: boolean;
  }) => Promise<unknown>;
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
    case 'skip_pass': return <Forward className={className} />;
    case 'hot_potato': return <Target className={className} />;
    case 'safe_round': return <ShieldCheck className={className} />;
    case 'extra_life': return <Heart className={`${className} fill-current`} />;
    case 'double_turn': return <Repeat2 className={className} />;
    case 'extra_time': return <Timer className={className} />;
    case 'time_pressure': return <Hourglass className={className} />;
    case 'double_points': return <Zap className={className} />;
    case 'swap_prompt': return <RefreshCw className={className} />;
    case 'reverse_order': return <ArrowLeftRight className={className} />;
    case 'point_steal': return <Magnet className={className} />;
    case 'boomerang': return <Undo2 className={className} />;
    case 'ink_cloud': return <CloudFog className={className} />;
    case 'chaos_shuffle': return <Shuffle className={className} />;
    case 'robin_hood': return <Scale className={className} />;
    case 'lucky_dip': return <Gift className={className} />;
    case 'joker_heist': return <Hand className={className} />;
    case 'earthquake': return <Activity className={className} />;
    case 'time_freeze': return <Snowflake className={className} />;
  }
}

function jokerIconAnimClass(type: JokerType): string {
  switch (type) {
    case 'reverse_order':
    case 'chaos_shuffle':
      return 'animate-joker-spin';
    case 'boomerang':
    case 'hot_potato':
    case 'skip_pass':
      return 'animate-joker-bounce';
    case 'earthquake':
    case 'time_pressure':
    case 'double_turn':
    case 'joker_heist':
      return 'animate-joker-shake';
    default:
      return '';
  }
}

const JOKER_ACCENT_STYLES: Record<
  JokerDefinition['accent'],
  {
    button: string;
    icon: string;
    hint: string;
    selected: string;
    picker: string;
    pickerTitle: string;
    pickerBtn: string;
    popupCard: string;
    popupBadge: string;
    popupTitle: string;
    popupBar: string;
  }
> = {
  cyan: {
    button: 'bg-[#00F5D4]/12 border-[#00F5D4]/50 text-cyan-100 hover:bg-[#00F5D4]/20 hover:border-[#00F5D4]',
    icon: 'text-[#00F5D4]', hint: 'text-cyan-300/85', selected: 'ring-2 ring-[#00F5D4]',
    picker: 'bg-cyan-950/35 border-[#00F5D4]/45', pickerTitle: 'text-cyan-200',
    pickerBtn: 'border-[#00F5D4]/50 hover:bg-[#00F5D4]/20 focus-visible:ring-[#00F5D4]',
    popupCard: 'bg-[#061822]/95 border-[#00F5D4]/65 shadow-[0_14px_38px_-10px_rgba(0,245,212,0.5)]',
    popupBadge: 'bg-[#00F5D4]/18 border-[#00F5D4]/45 text-[#00F5D4]', popupTitle: 'text-[#00F5D4]', popupBar: 'bg-[#00F5D4]',
  },
  emerald: {
    button: 'bg-emerald-500/12 border-emerald-400/50 text-emerald-100 hover:bg-emerald-500/20 hover:border-emerald-300',
    icon: 'text-emerald-300', hint: 'text-emerald-300/85', selected: 'ring-2 ring-emerald-300',
    picker: 'bg-emerald-950/35 border-emerald-400/45', pickerTitle: 'text-emerald-200',
    pickerBtn: 'border-emerald-400/50 hover:bg-emerald-500/20 focus-visible:ring-emerald-300',
    popupCard: 'bg-[#071B17]/95 border-emerald-400/65 shadow-[0_14px_38px_-10px_rgba(52,211,153,0.45)]',
    popupBadge: 'bg-emerald-500/20 border-emerald-400/45 text-emerald-300', popupTitle: 'text-emerald-300', popupBar: 'bg-emerald-400',
  },
  rose: {
    button: 'bg-[#FF2A85]/12 border-[#FF2A85]/50 text-rose-100 hover:bg-[#FF2A85]/20 hover:border-[#FF2A85]',
    icon: 'text-[#FF2A85]', hint: 'text-rose-300/85', selected: 'ring-2 ring-[#FF2A85]',
    picker: 'bg-rose-950/35 border-[#FF2A85]/45', pickerTitle: 'text-rose-200',
    pickerBtn: 'border-[#FF2A85]/50 hover:bg-[#FF2A85]/20 focus-visible:ring-[#FF2A85]',
    popupCard: 'bg-[#210918]/95 border-[#FF2A85]/65 shadow-[0_14px_38px_-10px_rgba(255,42,133,0.5)]',
    popupBadge: 'bg-[#FF2A85]/20 border-[#FF2A85]/45 text-[#FF2A85]', popupTitle: 'text-[#FF2A85]', popupBar: 'bg-[#FF2A85]',
  },
  violet: {
    button: 'bg-violet-500/15 border-violet-400/55 text-violet-100 hover:bg-violet-500/25 hover:border-violet-300',
    icon: 'text-violet-300', hint: 'text-violet-300/85', selected: 'ring-2 ring-violet-300',
    picker: 'bg-violet-950/40 border-violet-400/45', pickerTitle: 'text-violet-200',
    pickerBtn: 'border-violet-400/50 hover:bg-violet-500/25 focus-visible:ring-violet-300',
    popupCard: 'bg-[#170E2E]/95 border-violet-400/70 shadow-[0_14px_38px_-10px_rgba(167,139,250,0.52)]',
    popupBadge: 'bg-violet-500/22 border-violet-400/50 text-violet-200', popupTitle: 'text-violet-200', popupBar: 'bg-violet-400',
  },
  sky: {
    button: 'bg-sky-500/12 border-sky-400/50 text-sky-100 hover:bg-sky-500/20 hover:border-sky-300',
    icon: 'text-sky-300', hint: 'text-sky-300/85', selected: 'ring-2 ring-sky-300',
    picker: 'bg-sky-950/35 border-sky-400/45', pickerTitle: 'text-sky-200',
    pickerBtn: 'border-sky-400/50 hover:bg-sky-500/20 focus-visible:ring-sky-300',
    popupCard: 'bg-[#081729]/95 border-sky-400/65 shadow-[0_14px_38px_-10px_rgba(56,189,248,0.48)]',
    popupBadge: 'bg-sky-500/20 border-sky-400/45 text-sky-300', popupTitle: 'text-sky-300', popupBar: 'bg-sky-400',
  },
  orange: {
    button: 'bg-orange-500/14 border-orange-400/55 text-orange-100 hover:bg-orange-500/24 hover:border-orange-300',
    icon: 'text-orange-300', hint: 'text-orange-300/85', selected: 'ring-2 ring-orange-300',
    picker: 'bg-orange-950/40 border-orange-400/45', pickerTitle: 'text-orange-200',
    pickerBtn: 'border-orange-400/50 hover:bg-orange-500/25 focus-visible:ring-orange-300',
    popupCard: 'bg-[#261108]/95 border-orange-400/70 shadow-[0_14px_38px_-10px_rgba(249,115,22,0.52)]',
    popupBadge: 'bg-orange-500/22 border-orange-400/50 text-orange-300', popupTitle: 'text-orange-300', popupBar: 'bg-orange-400',
  },
  fuchsia: {
    button: 'bg-fuchsia-500/14 border-fuchsia-400/55 text-fuchsia-100 hover:bg-fuchsia-500/24 hover:border-fuchsia-300',
    icon: 'text-fuchsia-300', hint: 'text-fuchsia-300/85', selected: 'ring-2 ring-fuchsia-300',
    picker: 'bg-fuchsia-950/40 border-fuchsia-400/45', pickerTitle: 'text-fuchsia-200',
    pickerBtn: 'border-fuchsia-400/50 hover:bg-fuchsia-500/25 focus-visible:ring-fuchsia-300',
    popupCard: 'bg-[#230B29]/95 border-fuchsia-400/70 shadow-[0_14px_38px_-10px_rgba(232,121,249,0.52)]',
    popupBadge: 'bg-fuchsia-500/22 border-fuchsia-400/50 text-fuchsia-300', popupTitle: 'text-fuchsia-300', popupBar: 'bg-fuchsia-400',
  },
  indigo: {
    button: 'bg-indigo-500/14 border-indigo-400/55 text-indigo-100 hover:bg-indigo-500/24 hover:border-indigo-300',
    icon: 'text-indigo-300', hint: 'text-indigo-300/85', selected: 'ring-2 ring-indigo-300',
    picker: 'bg-indigo-950/40 border-indigo-400/45', pickerTitle: 'text-indigo-200',
    pickerBtn: 'border-indigo-400/50 hover:bg-indigo-500/25 focus-visible:ring-indigo-300',
    popupCard: 'bg-[#0E1230]/95 border-indigo-400/70 shadow-[0_14px_38px_-10px_rgba(129,140,248,0.5)]',
    popupBadge: 'bg-indigo-500/22 border-indigo-400/50 text-indigo-200', popupTitle: 'text-indigo-200', popupBar: 'bg-indigo-400',
  },
  teal: {
    button: 'bg-teal-500/14 border-teal-400/55 text-teal-100 hover:bg-teal-500/24 hover:border-teal-300',
    icon: 'text-teal-300', hint: 'text-teal-300/85', selected: 'ring-2 ring-teal-300',
    picker: 'bg-teal-950/40 border-teal-400/45', pickerTitle: 'text-teal-200',
    pickerBtn: 'border-teal-400/50 hover:bg-teal-500/25 focus-visible:ring-teal-300',
    popupCard: 'bg-[#061C1D]/95 border-teal-400/70 shadow-[0_14px_38px_-10px_rgba(45,212,191,0.5)]',
    popupBadge: 'bg-teal-500/22 border-teal-400/50 text-teal-200', popupTitle: 'text-teal-200', popupBar: 'bg-teal-400',
  },
  amber: {
    button: 'bg-amber-400/12 border-amber-400/55 text-amber-100 hover:bg-amber-400/20 hover:border-amber-300',
    icon: 'text-amber-300', hint: 'text-amber-300/85', selected: 'ring-2 ring-amber-300',
    picker: 'bg-amber-950/40 border-amber-400/45', pickerTitle: 'text-amber-200',
    pickerBtn: 'border-amber-400/50 hover:bg-amber-500/25 focus-visible:ring-amber-300',
    popupCard: 'bg-[#211706]/95 border-amber-400/70 shadow-[0_14px_38px_-10px_rgba(251,191,36,0.5)]',
    popupBadge: 'bg-amber-400/20 border-amber-400/50 text-amber-300', popupTitle: 'text-amber-300', popupBar: 'bg-amber-400',
  },
};

function getTargetPickerHeading(type: JokerType): string {
  switch (type) {
    case 'double_turn': return 'Wer muss 2× antworten?';
    case 'hot_potato': return 'Wem wirfst du den Zug zu?';
    case 'time_pressure': return 'Wer bekommt −3 Sek.?';
    case 'point_steal': return 'Wem klaust du bis zu 300 m?';
    case 'ink_cloud': return 'Wen hüllst du in eine Tintenwolke?';
    case 'joker_heist': return 'Wem klaust du einen Joker?';
    default: return 'Ziel wählen:';
  }
}

export const GameArena: React.FC<GameArenaProps> = ({
  room,
  transport,
  liveTypingPreview,
  playerColor,
  playerAvatar,
  serverOffsetMs,
  lastWordFeedback,
  onSendMessage,
  onUpdateName,
  onUpdateProfile,
  onLeaveRoom,
  onNotify,
  account,
  friends = [],
  onInviteFriend,
  onMatchFinished,
  onSaveAccountProfile,
}) => {
  const me = room.players.find((p) => p.id === room.myPlayerId);
  const isHost = Boolean(me?.isHost);
  const isTeamMode = Boolean(room.settings.teamMode);
  const myTeam = isTeamMode && me?.team && room.teams ? room.teams[me.team] : undefined;
  const enemyTeamId: TeamId | undefined = isTeamMode && me?.team ? otherTeamId(me.team) : undefined;
  const enemyTeam = enemyTeamId && room.teams ? room.teams[enemyTeamId] : undefined;
  const isMyTurn =
    room.phase === 'PLAYING' &&
    !me?.eliminated &&
    (isTeamMode
      ? Boolean(me?.team && me.team === room.activeTeam)
      : room.activePlayerId === room.myPlayerId);
  const activePlayer = room.players.find((p) => p.id === room.activePlayerId);
  const targetDepthMeters = room.settings.targetDepthMeters ?? 20000;
  const jokersEnabled = room.settings.enableJokers ?? true;
  const myJokers = room.myJokers ?? [];
  const canResumeCurrentPause =
    room.phase === 'PAUSED' &&
    (isHost || Boolean(room.teamTimeoutByTeam && me?.team === room.teamTimeoutByTeam));

  const [wordInput, setWordInput] = useState('');
  const [nameEdit, setNameEdit] = useState(me?.name ?? '');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showInviteFriends, setShowInviteFriends] = useState(false);
  const [invitedFriendIds, setInvitedFriendIds] = useState<string[]>([]);
  const [isShaking, setIsShaking] = useState(false);
  const [selectedTargetJokerId, setSelectedTargetJokerId] = useState<string | null>(null);
  const [pendingWord, setPendingWord] = useState<string | null>(null);
  const [showPendingSpinner, setShowPendingSpinner] = useState(false);
  const [showDepth, setShowDepth] = useState(false);
  const [localRejection, setLocalRejection] = useState<string | null>(null);
  const [scorePopup, setScorePopup] = useState<ScorePopupState | null>(null);
  const [jokerPopup, setJokerPopup] = useState<JokerPopupState | null>(null);
  const [heartBreak, setHeartBreak] = useState<HeartBreakState | null>(null);
  const [krillionBurstKey, setKrillionBurstKey] = useState<number | null>(null);
  const [victoryBurstKey, setVictoryBurstKey] = useState<number | null>(null);
  const onMatchFinishedRef = useRef(onMatchFinished);
  onMatchFinishedRef.current = onMatchFinished;

  const inputRef = useRef<HTMLInputElement | null>(null);
  const shakeTimerRef = useRef<number | null>(null);
  const pendingWordTimerRef = useRef<number | null>(null);
  const pendingSpinnerTimerRef = useRef<number | null>(null);
  const scorePopupTimerRef = useRef<number | null>(null);
  const jokerPopupTimerRef = useRef<number | null>(null);
  const jokerPopupSeqRef = useRef<number>(1);
  const heartBreakTimerRef = useRef<number | null>(null);
  const prevExtraTurnsRef = useRef<number>(me?.extraTurnsOwed ?? 0);
  const prevTimePenaltyRef = useRef<number>(me?.timePenaltyMs ?? 0);
  const prevPhaseForBurstRef = useRef<string>(room.phase);
  const lastTickSecRef = useRef<number | null>(null);
  const prevTurnNumberRef = useRef<number>(0);
  const prevEventIdRef = useRef<number>(0);
  const jokerRoomCodeRef = useRef<string>(room.code);
  const seenJokerIdsRef = useRef<Set<string> | null>(null);
  const typingThrottleTimerRef = useRef<number | null>(null);
  const typingLastSentAtRef = useRef<number>(0);
  const typingLastSentTextRef = useRef<string>('');
  const typingPendingTextRef = useRef<string | null>(null);

  const showJokerPopup = (jokerType: JokerType, title: string, subtitle: string, durationMs = 1750) => {
    const def = JOKER_CATALOG[jokerType];
    if (!def) return;
    if (jokerPopupTimerRef.current !== null) window.clearTimeout(jokerPopupTimerRef.current);
    const id = jokerPopupSeqRef.current++;
    setJokerPopup({ id, jokerType, title, subtitle, accent: def.accent, durationMs });
    jokerPopupTimerRef.current = window.setTimeout(() => {
      jokerPopupTimerRef.current = null;
      setJokerPopup((cur) => (cur?.id === id ? null : cur));
    }, durationMs);
  };

  useEffect(() => {
    if (me?.name) setNameEdit(me.name);
  }, [me?.name]);

  useEffect(() => {
    if (room.phase === 'LOBBY') {
      prevTurnNumberRef.current = 0;
      prevEventIdRef.current = 0;
      lastTickSecRef.current = null;
      prevExtraTurnsRef.current = 0;
      prevTimePenaltyRef.current = 0;
      setJokerPopup(null);
      setHeartBreak(null);
    }
  }, [room.phase, room.code]);

  useEffect(() => {
    prevTurnNumberRef.current = 0;
    prevEventIdRef.current = 0;
    lastTickSecRef.current = null;
    prevExtraTurnsRef.current = 0;
    prevTimePenaltyRef.current = 0;
    setJokerPopup(null);
    setInvitedFriendIds([]);
    setShowInviteFriends(false);
  }, [room.code]);

  // Smooth 50ms timer tick for live turn bar & 30s team timeout countdown
  const hasTeamTimeoutClock = room.phase === 'PAUSED' && Boolean(room.teamTimeoutEndsAt);
  useEffect(() => {
    if (room.phase !== 'COUNTDOWN' && room.phase !== 'PLAYING' && !hasTeamTimeoutClock) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 50);
    return () => window.clearInterval(id);
  }, [room.phase, room.turnNumber, room.currentRound, hasTeamTimeoutClock]);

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
    if (pendingSpinnerTimerRef.current !== null) {
      window.clearTimeout(pendingSpinnerTimerRef.current);
      pendingSpinnerTimerRef.current = null;
    }
    setPendingWord(null);
    setShowPendingSpinner(false);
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
      if (pendingSpinnerTimerRef.current !== null) window.clearTimeout(pendingSpinnerTimerRef.current);
      if (scorePopupTimerRef.current !== null) window.clearTimeout(scorePopupTimerRef.current);
      if (jokerPopupTimerRef.current !== null) window.clearTimeout(jokerPopupTimerRef.current);
      if (heartBreakTimerRef.current !== null) window.clearTimeout(heartBreakTimerRef.current);
      cancelTypingThrottle();
    };
  }, []);

  // Victory confetti burst when entering GAME_OVER
  useEffect(() => {
    const prev = prevPhaseForBurstRef.current;
    prevPhaseForBurstRef.current = room.phase;
    if (room.phase === 'GAME_OVER' && prev !== 'GAME_OVER') {
      setVictoryBurstKey((n) => (n ?? 0) + 1);
      onMatchFinishedRef.current?.();
    }
  }, [room.phase]);

  // Brief non-blocking reminder when a queued double-turn or time-pressure triggers on my turn
  useEffect(() => {
    const curExtra = me?.extraTurnsOwed ?? 0;
    const curPenalty = me?.timePenaltyMs ?? 0;
    const prevExtra = prevExtraTurnsRef.current;
    const prevPenalty = prevTimePenaltyRef.current;
    prevExtraTurnsRef.current = curExtra;
    prevTimePenaltyRef.current = curPenalty;

    if (room.phase !== 'PLAYING' || !isMyTurn || !me) return;
    if (prevExtra > 0 && curExtra === 0) {
      showJokerPopup('double_turn', 'NOCHMAL DRAN!', 'Doppelzug aktiv – gib jetzt deine 2. Antwort ein!', 2400);
    } else if (prevPenalty > 0 && curPenalty === 0) {
      showJokerPopup('time_pressure', '−3 SEK. ZEITDRUCK!', 'Dieser Zug ist 3 Sekunden kürzer – schnell tippen!', 2300);
    }
  }, [me?.extraTurnsOwed, me?.timePenaltyMs, isMyTurn, room.phase, room.turnNumber]);

  // Sound + visual feedback on turn events (accepted popup, krillion confetti, life lost, joker)
  useEffect(() => {
    const ev = room.lastTurnEvent;
    if (!ev || ev.id === prevEventIdRef.current) return;
    prevEventIdRef.current = ev.id;
    if (ev.type === 'accepted') {
      const meters = (ev.points ?? 0) * 10;
      const tier = ev.tier ?? 'schwarm';
      const isKrillion = tier === 'krillion';
      setScorePopup({
        id: ev.id,
        text: `+${meters.toLocaleString('de-DE')} m${ev.wasDoubled ? ' · 2×' : ''}`,
        tier,
        isKrillion,
      });
      if (scorePopupTimerRef.current !== null) window.clearTimeout(scorePopupTimerRef.current);
      scorePopupTimerRef.current = window.setTimeout(() => setScorePopup(null), 1850);
      if (isKrillion) {
        setKrillionBurstKey(ev.id);
      }
    } else if (ev.type === 'life_lost' || ev.type === 'eliminated') {
      soundFX.playLifeLost();
      const isMe =
        ev.playerId === room.myPlayerId ||
        Boolean(isTeamMode && myTeam && (ev.playerId === myTeam.id || ev.playerName === myTeam.name));
      setHeartBreak({
        id: ev.id,
        playerName: ev.playerName,
        isMe,
        eliminated: ev.type === 'eliminated',
        remainingLives: ev.remainingLives,
      });
      if (heartBreakTimerRef.current !== null) window.clearTimeout(heartBreakTimerRef.current);
      heartBreakTimerRef.current = window.setTimeout(() => setHeartBreak(null), 1050);
    } else if (ev.type === 'joker_used') {
      soundFX.playJokerUse();
      const jt = ev.jokerType;
      if (!jt) return;
      const isTarget =
        (ev.targetPlayerId === room.myPlayerId ||
          Boolean(isTeamMode && myTeam && (ev.targetPlayerId === myTeam.id || ev.targetPlayerName === myTeam.name))) &&
        ev.playerId !== room.myPlayerId;
      const isActor = ev.playerId === room.myPlayerId;
      const stolen = (ev.stolenMeters ?? ev.deltaMeters ?? 300).toLocaleString('de-DE');
      if (isTarget) {
        if (jt === 'double_turn') {
          showJokerPopup(
            jt,
            'DOPPELZUG!',
            `${ev.playerName} trifft dich – du musst 2× hintereinander antworten!`,
            2800
          );
        } else if (jt === 'hot_potato') {
          showJokerPopup(
            jt,
            'HEISSE KARTOFFEL!',
            `${ev.playerName} wirft dir den Zug direkt zu – du bist sofort dran!`,
            2600
          );
        } else if (jt === 'time_pressure') {
          showJokerPopup(
            jt,
            'ZEITDRUCK! −3 SEK.',
            `${ev.playerName} zieht dir 3 Sekunden ab – schnell tippen!`,
            2600
          );
        } else if (jt === 'point_steal') {
          showJokerPopup(
            jt,
            `TIEFENRAUB! −${stolen} m`,
            `${ev.playerName} klaut dir ${stolen} m Tiefe und schreibt sie sich gut!`,
            2400
          );
        } else if (jt === 'skip_pass') {
          showJokerPopup(
            jt,
            'WEITERGEGEBEN!',
            `${ev.playerName} gibt den Zug an dich ab – du bist jetzt dran!`,
            2500
          );
        } else if (jt === 'boomerang') {
          showJokerPopup(
            jt,
            'BUMERANG!',
            `${ev.playerName} schleudert den Zug sofort zurück – du bist wieder dran!`,
            2700
          );
        } else if (jt === 'ink_cloud') {
          showJokerPopup(
            jt,
            'TINTENWOLKE!',
            `${ev.playerName} verdeckt dir für einen Zug alle bereits genannten Wörter!`,
            2600
          );
        } else if (jt === 'robin_hood') {
          showJokerPopup(
            jt,
            `ROBIN HOOD! −${stolen} m`,
            `${ev.playerName} nimmt dir als Führung ${stolen} m ab und teilt sie um!`,
            2500
          );
        } else if (jt === 'joker_heist') {
          const stolenName = ev.stolenJokerType ? JOKER_CATALOG[ev.stolenJokerType]?.label : 'einen Joker';
          showJokerPopup(
            jt,
            'TASCHENDIEB!',
            `${ev.playerName} klaut dir „${stolenName}“!`,
            2700
          );
        } else if (jt === 'earthquake') {
          showJokerPopup(
            jt,
            'SEEBEBEN! −150 m',
            `${ev.playerName} erschüttert euch – ihr verliert 150 m Tiefe!`,
            2600
          );
        }
      } else if (jt === 'earthquake') {
        showJokerPopup(
          jt,
          'SEEBEBEN! −150 m',
          isActor
            ? 'Alle Gegner verlieren 150 m Tiefe!'
            : `${ev.playerName} löst ein Seebeben aus – alle Gegner −150 m!`,
          2600
        );
      } else if (jt === 'swap_prompt') {
        showJokerPopup(jt, 'NEUE FRAGE!', `${ev.playerName} tauscht die aktuelle Aufgabe aus!`, 2200);
      } else if (jt === 'reverse_order') {
        showJokerPopup(jt, 'RICHTUNGSWECHSEL!', `${ev.playerName} dreht die Spielreihenfolge ab sofort um!`, 2200);
      } else if (jt === 'chaos_shuffle') {
        showJokerPopup(jt, 'SALATSCHLEUDER!', `${ev.playerName} würfelt die gesamte Spielreihenfolge neu durch!`, 2300);
      } else if (jt === 'robin_hood') {
        showJokerPopup(
          jt,
          'ROBIN HOOD!',
          ev.outcomeText || `${ev.playerName} verteilt Tiefe von der Führung nach unten um!`,
          2300
        );
      } else if (jt === 'lucky_dip') {
        showJokerPopup(
          jt,
          'WUNDERTÜTE!',
          ev.outcomeText || (isActor ? 'Überraschungseffekt ausgelöst!' : `${ev.playerName} zieht eine Wundertüte!`),
          2700
        );
      } else if (isActor) {
        if (jt === 'extra_time') {
          showJokerPopup(jt, '+5 SEKUNDEN!', 'Dein laufender Timer wurde um 5 Sekunden verlängert.', 1900);
        } else if (jt === 'time_freeze') {
          showJokerPopup(jt, 'EISZEIT!', 'Volle Uhr + 3 Sekunden Bonus für diesen Zug!', 2300);
        } else if (jt === 'joker_heist') {
          const stolenName = ev.stolenJokerType ? JOKER_CATALOG[ev.stolenJokerType]?.label : 'einen Joker';
          showJokerPopup(jt, 'TASCHENDIEB!', `Von ${ev.targetPlayerName ?? 'Gegner'} gemopst: ${stolenName}!`, 2400);
        } else if (jt === 'double_points') {
          showJokerPopup(jt, '2× TIEFE AKTIV!', 'Dein nächstes richtiges Wort zählt doppelt!', 1900);
        } else if (jt === 'extra_life') {
          showJokerPopup(jt, '+1 LEBEN!', 'Du erhältst ein zusätzliches Herz.', 1900);
        } else if (jt === 'safe_round') {
          showJokerPopup(jt, 'RUNDE SICHER!', 'Du setzt diese Frage geschützt aus.', 2000);
        } else if (jt === 'point_steal') {
          showJokerPopup(jt, `TIEFENRAUB! +${stolen} m`, `Von ${ev.targetPlayerName ?? 'Gegner'} gemopst!`, 2000);
        } else if (jt === 'ink_cloud') {
          showJokerPopup(
            jt,
            'TINTENWOLKE!',
            `${ev.targetPlayerName ?? 'Gegner'} sieht im nächsten Zug keine genannten Wörter!`,
            2100
          );
        } else if (jt === 'boomerang') {
          showJokerPopup(
            jt,
            'BUMERANG!',
            `Zug zurückgeworfen an ${ev.targetPlayerName ?? 'Vorgänger'}!`,
            2100
          );
        }
      }
    }
  }, [room.lastTurnEvent, room.myPlayerId, isTeamMode, myTeam?.id, myTeam?.name]);

  // Notify + chime whenever a brand-new joker is earned during play
  useEffect(() => {
    const jokers = room.myJokers ?? [];
    if (jokerRoomCodeRef.current !== room.code) {
      jokerRoomCodeRef.current = room.code;
      seenJokerIdsRef.current = new Set(jokers.map((j) => j.id));
      setSelectedTargetJokerId(null);
      return;
    }
    if (room.phase === 'LOBBY' || room.phase === 'COUNTDOWN') {
      seenJokerIdsRef.current = new Set(jokers.map((j) => j.id));
      setSelectedTargetJokerId(null);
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

  // Close target picker if the selected joker was consumed or match paused
  useEffect(() => {
    if (!selectedTargetJokerId) return;
    const stillOwned = (room.myJokers ?? []).some((j) => j.id === selectedTargetJokerId);
    if (!stillOwned || room.phase !== 'PLAYING') {
      setSelectedTargetJokerId(null);
    }
  }, [selectedTargetJokerId, room.myJokers, room.phase]);

  const syncedNow = nowMs + serverOffsetMs;
  const activeEndsAt = room.turnEndsAt ?? room.roundEndsAt;
  const teamTimeoutRemainingMs =
    room.phase === 'PAUSED' && room.teamTimeoutEndsAt
      ? Math.max(0, room.teamTimeoutEndsAt - syncedNow)
      : 0;
  const hasActiveDeadline =
    (room.phase === 'PLAYING' && Boolean(activeEndsAt)) ||
    (room.phase === 'COUNTDOWN' && Boolean(room.countdownEndsAt)) ||
    (room.phase === 'PAUSED' && Boolean(room.teamTimeoutEndsAt));

  const remainingMs =
    room.phase === 'PLAYING' && activeEndsAt
      ? Math.max(0, activeEndsAt - syncedNow)
      : room.phase === 'PAUSED' && room.pausedRemainingMs
        ? room.pausedRemainingMs
        : room.phase === 'COUNTDOWN' && room.countdownEndsAt
          ? Math.max(0, room.countdownEndsAt - syncedNow)
          : 0;

  const isTimerAtZero =
    room.phase === 'PAUSED' && room.teamTimeoutEndsAt
      ? teamTimeoutRemainingMs <= 0
      : remainingMs <= 0;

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
      !room.inkBlinded &&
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
    setShowPendingSpinner(false);
    if (pendingSpinnerTimerRef.current !== null) window.clearTimeout(pendingSpinnerTimerRef.current);
    pendingSpinnerTimerRef.current = window.setTimeout(() => {
      pendingSpinnerTimerRef.current = null;
      setShowPendingSpinner(true);
    }, 180);
    if (pendingWordTimerRef.current !== null) window.clearTimeout(pendingWordTimerRef.current);
    pendingWordTimerRef.current = window.setTimeout(() => {
      pendingWordTimerRef.current = null;
      if (pendingSpinnerTimerRef.current !== null) {
        window.clearTimeout(pendingSpinnerTimerRef.current);
        pendingSpinnerTimerRef.current = null;
      }
      setPendingWord(null);
      setShowPendingSpinner(false);
    }, 3200);
    setWordInput('');
    inputRef.current?.focus();
  };

  const eligiblePlayersCount = room.players.filter((p) => !p.eliminated && !p.isSafeThisRound).length;

  const getEligibleJokerTargets = (jokerType: JokerType): PlayerInfo[] =>
    room.players.filter((p) => {
      if (p.id === room.myPlayerId || p.eliminated) return false;
      if (jokerType !== 'point_steal' && jokerType !== 'joker_heist' && p.isSafeThisRound) return false;
      if (jokerType === 'double_turn' && (p.extraTurnsOwed ?? 0) >= 1) return false;
      if (jokerType === 'time_pressure') {
        if (p.id === room.activePlayerId && remainingMs <= MIN_TURN_AFTER_PENALTY_MS) return false;
        if (p.id !== room.activePlayerId && (p.timePenaltyMs ?? 0) > 0) return false;
      }
      if (jokerType === 'point_steal' && p.score <= 0) return false;
      if (jokerType === 'joker_heist' && p.jokerCount <= 0) return false;
      return true;
    });

  const getJokerDisabledReason = (joker: PlayerJoker): string | null => {
    if (room.phase !== 'PLAYING') return 'Pausiert';
    const def = JOKER_CATALOG[joker.type];
    if (!def) return 'Unbekannt';
    if (
      isTeamMode &&
      (joker.type === 'reverse_order' || joker.type === 'safe_round' || joker.type === 'chaos_shuffle')
    ) {
      return 'Nur im Solo';
    }
    if (def.requiresOwnTurn && !isMyTurn) return isTeamMode ? 'Im Team-Zug' : 'In deinem Zug';
    if (joker.type === 'safe_round' && me?.isSafeThisRound) return 'Schon sicher';
    if (joker.type === 'extra_life') {
      const currentLives = isTeamMode ? (myTeam?.lives ?? 0) : (me?.lives ?? 0);
      if (currentLives >= MAX_PLAYER_LIVES) return 'Max. Leben';
    }
    if (joker.type === 'double_points') {
      const active = isTeamMode ? Boolean(myTeam?.doublePointsActive) : Boolean(me?.doublePointsActive);
      if (active) return 'Aktiv';
    }
    if (joker.type === 'reverse_order' && eligiblePlayersCount < 3) return 'Ab 3 Spielern';
    if (joker.type === 'chaos_shuffle' && eligiblePlayersCount < 3) return 'Ab 3 Spielern';
    if (joker.type === 'boomerang' && !isTeamMode && room.turnNumber <= 1) return 'Erst nach Zug 1';
    if (joker.type === 'robin_hood') {
      if (isTeamMode) {
        if (!enemyTeam || enemyTeam.score <= 0 || enemyTeam.score <= (myTeam?.score ?? 0)) {
          return 'Du führst schon';
        }
      } else {
        const leaderScore = room.players.reduce(
          (max, p) => (p.eliminated ? max : Math.max(max, p.score)),
          0
        );
        if (leaderScore <= 0 || (me?.score ?? 0) >= leaderScore) return 'Du führst schon';
      }
    }
    if (joker.type === 'earthquake') {
      if (isTeamMode) {
        if (!enemyTeam || enemyTeam.score <= 0) return 'Keine Tiefe';
      } else if (!room.players.some((p) => p.id !== room.myPlayerId && !p.eliminated && p.depthMeters > 0)) {
        return 'Keine Tiefe';
      }
    }
    if (joker.type === 'time_freeze' && !isMyTurn) return isTeamMode ? 'Im Team-Zug' : 'In deinem Zug';
    if (joker.type === 'swap_prompt' && room.settings.totalRounds <= 1) return 'Keine weitere';
    if (isTeamMode && def.requiresTarget) {
      if (!enemyTeam) return 'Kein Ziel';
      if (joker.type === 'double_turn' && enemyTeam.extraTurnsOwed >= 1) return 'Schon aktiv';
      if (
        joker.type === 'ink_cloud' &&
        (enemyTeam.inkedTurn === -1 || enemyTeam.inkedTurn === room.turnNumber)
      ) {
        return 'Schon aktiv';
      }
      if (joker.type === 'time_pressure') {
        if (room.activeTeam === enemyTeamId && remainingMs <= MIN_TURN_AFTER_PENALTY_MS) {
          return 'Zu knapp';
        }
        if (room.activeTeam !== enemyTeamId && enemyTeam.timePenaltyMs > 0) return 'Schon aktiv';
      }
      if (joker.type === 'point_steal' && enemyTeam.score <= 0) return 'Keine Tiefe';
      if (
        joker.type === 'joker_heist' &&
        !room.players.some((p) => p.team === enemyTeamId && !p.eliminated && p.jokerCount > 0)
      ) {
        return 'Kein Joker';
      }
      return null;
    }
    if (def.requiresTarget && getEligibleJokerTargets(joker.type).length === 0) {
      return joker.type === 'point_steal'
        ? 'Keine Tiefe'
        : joker.type === 'joker_heist'
          ? 'Kein Joker'
          : 'Kein Ziel';
    }
    return null;
  };

  const handleJokerClick = (joker: PlayerJoker) => {
    if (getJokerDisabledReason(joker)) return;
    const def = JOKER_CATALOG[joker.type];
    if (isTeamMode && def?.requiresTarget) {
      setSelectedTargetJokerId(null);
      onSendMessage({ type: 'use_joker', jokerId: joker.id });
      if (isMyTurn && joker.type !== 'hot_potato') inputRef.current?.focus();
      return;
    }
    if (def?.requiresTarget) {
      const targets = getEligibleJokerTargets(joker.type);
      if (targets.length === 1) {
        setSelectedTargetJokerId(null);
        onSendMessage({ type: 'use_joker', jokerId: joker.id, targetPlayerId: targets[0].id });
        if (isMyTurn && joker.type !== 'hot_potato') inputRef.current?.focus();
      } else {
        setSelectedTargetJokerId((prev) => (prev === joker.id ? null : joker.id));
      }
      return;
    }
    setSelectedTargetJokerId(null);
    onSendMessage({ type: 'use_joker', jokerId: joker.id });
    if (isMyTurn && joker.type !== 'skip_pass' && joker.type !== 'safe_round' && joker.type !== 'boomerang') {
      inputRef.current?.focus();
    }
  };

  const handleConfirmJokerTarget = (targetPlayerId: string) => {
    if (!selectedTargetJokerId) return;
    const joker = myJokers.find((j) => j.id === selectedTargetJokerId);
    const jokerId = selectedTargetJokerId;
    setSelectedTargetJokerId(null);
    onSendMessage({ type: 'use_joker', jokerId, targetPlayerId });
    if (isMyTurn && joker?.type !== 'hot_potato') inputRef.current?.focus();
  };

  const handleNameSave = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = nameEdit.trim();
    if (!clean) return;
    onUpdateName(clean);
    onSendMessage({ type: 'update_profile', name: clean });
  };

  const handleSelectColor = (color: string) => {
    onUpdateProfile({ color });
    onSendMessage({ type: 'update_profile', color });
    if (account && onSaveAccountProfile) {
      void onSaveAccountProfile({ color });
    }
  };

  const handleSelectAvatar = (avatar: AvatarId) => {
    onUpdateProfile({ avatar });
    onSendMessage({ type: 'update_profile', avatar });
    if (account && onSaveAccountProfile) {
      void onSaveAccountProfile({ avatar, useCustomAvatar: false });
    }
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
    const teamAPlayers = room.players.filter((p) => p.team === 'A');
    const teamBPlayers = room.players.filter((p) => p.team === 'B');
    const unassignedCount = room.players.filter((p) => !p.team).length;
    const hasEnoughTeamPlayers = !isTeamMode || room.players.length >= MIN_TEAM_PLAYERS;
    const hasBothTeams =
      !isTeamMode ||
      (teamAPlayers.length >= 1 && teamBPlayers.length >= 1) ||
      (unassignedCount > 0 && room.players.length >= MIN_TEAM_PLAYERS);
    const canHostStart = unreadyPlayers.length === 0 && hasEnoughTeamPlayers && hasBothTeams;
    const visibleAvatarIds: AvatarId[] = [
      ...LOBBY_BASE_AVATAR_IDS,
      ...UNLOCKABLE_AVATAR_IDS.filter((id) =>
        hasUnlockedAvatar(account?.unlockedRewards ?? [], id)
      ),
    ];
    const customPhotoSafePath = account?.hasCustomAvatar
      ? safeCustomAvatarUrl(account.customAvatarUrl)
      : undefined;
    const isUsingCustomPhoto = Boolean(account?.useCustomAvatar && (me?.customAvatarUrl || customPhotoSafePath));
    const activeAccountIds = new Set(room.players.map((p) => p.accountId).filter(Boolean));
    const invitableFriends = friends.filter((f) => !activeAccountIds.has(f.id));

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
              {isTeamMode && (
                <>
                  <span>·</span>
                  <span className="text-[#00F5D4] font-semibold">Teamrunde</span>
                </>
              )}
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

            {account && invitableFriends.length > 0 && onInviteFriend && (
              <button
                type="button"
                onClick={() => setShowInviteFriends((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                  showInviteFriends
                    ? 'bg-[#00F5D4]/15 border-[#00F5D4]/60 text-[#00F5D4]'
                    : 'bg-[#070B18] border-slate-700 hover:border-[#00F5D4]/60 text-slate-100'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5 text-[#00F5D4]" />
                <span>Freunde einladen</span>
              </button>
            )}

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

        {showInviteFriends && account && onInviteFriend && (
          <div className="bg-[#0B1022]/95 border border-[#00F5D4]/30 rounded-2xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-200">
                Freunde in Lobby {room.code} einladen
              </span>
              <button
                type="button"
                onClick={() => setShowInviteFriends(false)}
                className="text-slate-400 hover:text-slate-100"
                aria-label="Schließen"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {invitableFriends.length === 0 ? (
              <p className="text-xs text-slate-400">Alle deine Freunde sind schon in dieser Lobby.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {invitableFriends.map((f) => {
                  const alreadySent = invitedFriendIds.includes(f.id);
                  return (
                    <div
                      key={f.id}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#070B18] border border-slate-800 px-3 py-1.5"
                    >
                      <PlayerAvatar
                        name={f.displayName}
                        color={f.color}
                        avatar={f.avatar}
                        customAvatarUrl={f.customAvatarUrl}
                        size="xs"
                      />
                      <span className="text-xs font-semibold text-slate-100">{f.displayName}</span>
                      <button
                        type="button"
                        disabled={alreadySent}
                        onClick={() => {
                          onInviteFriend(f.id);
                          setInvitedFriendIds((prev) => (prev.includes(f.id) ? prev : [...prev, f.id]));
                        }}
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-lg transition-colors ${
                          alreadySent
                            ? 'text-slate-500 cursor-default'
                            : 'bg-[#00F5D4]/20 text-[#00F5D4] hover:bg-[#00F5D4]/30'
                        }`}
                      >
                        {alreadySent ? 'Gesendet' : 'Einladen'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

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
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0"
                >
                  OK
                </button>
              </form>

              {/* Compact 1-click Avatar & Color Picker */}
              <div className="rounded-xl bg-[#070B18] border border-slate-800/90 p-3 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] min-w-0">
                    <span className="font-semibold text-slate-400">Dein Profil</span>
                    <span className="text-slate-600">·</span>
                    <span className="text-slate-200 font-medium truncate">
                      {isUsingCustomPhoto
                        ? 'Eigenes Foto'
                        : AVATAR_LABELS[(me?.avatar || playerAvatar || DEFAULT_LOBBY_AVATAR) as AvatarId]}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {account?.hasCustomAvatar && !account.useCustomAvatar && onSaveAccountProfile && (
                      <button
                        type="button"
                        onClick={() => void onSaveAccountProfile({ useCustomAvatar: true })}
                        className="px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-[#00F5D4] transition-colors"
                      >
                        Foto nutzen
                      </button>
                    )}
                    <PlayerAvatar
                      name={me?.name || nameEdit || 'Du'}
                      color={me?.color || playerColor || '#00F5D4'}
                      avatar={me?.avatar || playerAvatar || DEFAULT_LOBBY_AVATAR}
                      customAvatarUrl={me?.customAvatarUrl}
                      equippedPet={me?.equippedPet}
                      avatarAnimation={me?.avatarAnimation}
                      avatarFrame={me?.avatarFrame}
                      size="sm"
                      glow
                    />
                  </div>
                </div>
                <div className="grid grid-cols-6 gap-1.5" role="group" aria-label="Avatar wählen">
                  {customPhotoSafePath && onSaveAccountProfile && (
                    <button
                      type="button"
                      title="Eigenes Profilbild"
                      aria-label="Avatar: Eigenes Profilbild"
                      aria-pressed={isUsingCustomPhoto}
                      onClick={() => void onSaveAccountProfile({ useCustomAvatar: true })}
                      className={`h-10 rounded-lg border overflow-hidden flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00F5D4] ${
                        isUsingCustomPhoto
                          ? 'bg-slate-900'
                          : 'bg-[#0B1022] border-slate-800 hover:border-slate-700'
                      }`}
                      style={
                        isUsingCustomPhoto
                          ? { borderColor: me?.color || playerColor || '#00F5D4' }
                          : undefined
                      }
                    >
                      <img
                        src={apiUrl(customPhotoSafePath)}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                        draggable={false}
                      />
                    </button>
                  )}
                  {visibleAvatarIds.map((avatarId) => {
                    const imgSrc = AVATAR_IMAGE_MAP[avatarId];
                    const Icon = AVATAR_ICON_MAP[avatarId];
                    const activeColor = me?.color || playerColor || '#00F5D4';
                    const isSelected =
                      !isUsingCustomPhoto &&
                      (me?.avatar || playerAvatar || DEFAULT_LOBBY_AVATAR) === avatarId;
                    return (
                      <button
                        key={avatarId}
                        type="button"
                        title={AVATAR_LABELS[avatarId]}
                        aria-label={`Avatar: ${AVATAR_LABELS[avatarId]}`}
                        aria-pressed={isSelected}
                        onClick={() => handleSelectAvatar(avatarId)}
                        className={`h-10 rounded-lg border overflow-hidden flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00F5D4] ${
                          isSelected
                            ? 'bg-slate-900'
                            : 'bg-[#0B1022] border-slate-800 text-slate-400 hover:text-slate-100 hover:border-slate-700'
                        }`}
                        style={
                          isSelected
                            ? { borderColor: activeColor, color: activeColor, backgroundColor: `${activeColor}1a` }
                            : undefined
                        }
                      >
                        {imgSrc ? (
                          <img
                            src={imgSrc}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                            draggable={false}
                          />
                        ) : isSvgRewardArtId(avatarId) ? (
                          <RewardSvgBadge id={avatarId} className="w-full h-full" />
                        ) : (
                          Icon && <Icon className="w-4 h-4" />
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Farbe wählen">
                  {PLAYER_COLORS.map((hex) => {
                    const isSelected = (me?.color || playerColor) === hex;
                    return (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Farbe ${hex}`}
                        aria-pressed={isSelected}
                        onClick={() => handleSelectColor(hex)}
                        className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-200 ${
                          isSelected ? 'scale-110 ring-2 ring-slate-100 ring-offset-1 ring-offset-[#070B18]' : 'hover:scale-105'
                        }`}
                      >
                        <span
                          className="w-5 h-5 rounded-full"
                          style={{ backgroundColor: hex }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              {isTeamMode ? (
                <div className="flex flex-col gap-3">
                  {(['A', 'B'] as TeamId[]).map((tid) => {
                    const meta = TEAM_META[tid];
                    const members = room.players.filter(
                      (p) => p.team === tid || (!p.team && tid === 'A')
                    );
                    const isMyCurrentTeam = me?.team === tid;
                    const targetSwap = otherTeamId(tid);
                    return (
                      <div
                        key={tid}
                        className="rounded-xl bg-[#070B18] border p-3 flex flex-col gap-2"
                        style={{ borderColor: `${meta.color}44` }}
                      >
                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-800/80">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: meta.color }}
                            />
                            <span
                              className="text-xs font-extrabold tracking-wide truncate"
                              style={{ color: meta.color }}
                            >
                              {meta.name}
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-slate-400">
                              ({members.length})
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-[#FF2A85]">
                              <Heart className="w-3 h-3 fill-current" />
                              {room.settings.startingLives}
                            </span>
                            {!isMyCurrentTeam && (
                              <button
                                type="button"
                                onClick={() => onSendMessage({ type: 'set_team', team: tid })}
                                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-100 transition-colors"
                              >
                                Wechseln
                              </button>
                            )}
                          </div>
                        </div>

                        {members.length === 0 ? (
                          <p className="text-[11px] text-slate-500 py-1.5 text-center">
                            Noch niemand in diesem Team
                          </p>
                        ) : (
                          <div className="flex flex-col gap-1.5">
                            {members.map((p) => (
                              <div
                                key={p.id}
                                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#0B1022]/90"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <PlayerAvatar
                                    name={p.name}
                                    color={p.color}
                                    avatar={p.avatar}
                                    customAvatarUrl={p.customAvatarUrl}
                                    equippedPet={p.equippedPet}
                                    avatarAnimation={p.avatarAnimation}
                                    avatarFrame={p.avatarFrame}
                                    showPet
                                    size="md"
                                    glow={p.isHost || p.isReady}
                                  />
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span className="text-xs font-semibold text-slate-100 truncate">
                                        {p.name}
                                        {p.id === room.myPlayerId && (
                                          <span className="text-[11px] text-slate-400 ml-1">(Du)</span>
                                        )}
                                      </span>
                                      {typeof p.level === 'number' && (
                                        <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                                          Lv. {p.level}
                                        </span>
                                      )}
                                      {p.isHost && <Crown className="w-3 h-3 text-amber-400 shrink-0" />}
                                    </div>
                                    {p.equippedTitle && TITLE_LABELS[p.equippedTitle] && (
                                      <p className="text-[10px] text-[#00F5D4]/80 truncate">
                                        {TITLE_LABELS[p.equippedTitle]}
                                      </p>
                                    )}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span
                                    className={`text-[11px] font-semibold ${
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
                                    <>
                                      <button
                                        type="button"
                                        title={`In ${TEAM_META[targetSwap].name} verschieben`}
                                        onClick={() =>
                                          onSendMessage({
                                            type: 'set_team',
                                            team: targetSwap,
                                            targetPlayerId: p.id,
                                          })
                                        }
                                        className="p-1 text-slate-400 hover:text-[#00F5D4] transition-colors"
                                      >
                                        <ArrowLeftRight className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        title="Entfernen"
                                        onClick={() =>
                                          onSendMessage({ type: 'kick_player', targetPlayerId: p.id })
                                        }
                                        className="p-1 text-slate-500 hover:text-[#FF2A85]"
                                      >
                                        <UserX className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {isHost && (
                    <p className="text-[11px] text-slate-500 text-center">
                      Alle können selbst wechseln – als Host kannst du Mitspieler mit dem Pfeil verschieben.
                    </p>
                  )}
                </div>
              ) : (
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
                          <PlayerAvatar
                            name={p.name}
                            color={p.color}
                            avatar={p.avatar}
                            customAvatarUrl={p.customAvatarUrl}
                            equippedPet={p.equippedPet}
                            avatarAnimation={p.avatarAnimation}
                            avatarFrame={p.avatarFrame}
                            showPet
                            size="md"
                            glow={p.isHost || p.isReady}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-sm font-semibold text-slate-100 truncate">
                                {p.name}
                                {p.id === room.myPlayerId && (
                                  <span className="text-xs text-slate-400 ml-1">(Du)</span>
                                )}
                              </span>
                              {typeof p.level === 'number' && (
                                <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                                  Lv. {p.level}
                                </span>
                              )}
                              {p.isHost && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                            </div>
                            {p.equippedTitle && TITLE_LABELS[p.equippedTitle] && (
                              <p className="text-[11px] text-[#00F5D4]/80 truncate">
                                {TITLE_LABELS[p.equippedTitle]}
                              </p>
                            )}
                          </div>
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
              )}

              <div className="pt-2">
                {isHost ? (
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      disabled={!canHostStart}
                      onClick={() => onSendMessage({ type: 'start_game' })}
                      className={`w-full py-3.5 px-4 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00F5D4] ${
                        canHostStart
                          ? 'bg-[#00F5D4] hover:bg-cyan-300 text-slate-950 active:scale-[0.98] cursor-pointer'
                          : 'bg-slate-800/90 text-slate-400 border border-slate-700 cursor-not-allowed'
                      }`}
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>
                        {canHostStart
                          ? isTeamMode
                            ? 'Teamrunde starten'
                            : 'Spiel starten'
                          : !hasEnoughTeamPlayers
                            ? `Mind. ${MIN_TEAM_PLAYERS} Spieler nötig (${room.players.length}/${MIN_TEAM_PLAYERS})`
                            : !hasBothTeams
                              ? 'Beide Teams brauchen mind. 1 Spieler'
                              : `Warte auf Bereit (${readyCount}/${room.players.length})`}
                      </span>
                    </button>
                    {!canHostStart && unreadyPlayers.length > 0 && hasEnoughTeamPlayers && hasBothTeams && (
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
                  <button
                    type="button"
                    onClick={() => onSendMessage({ type: 'toggle_ready' })}
                    className={`w-full py-3.5 px-4 rounded-xl font-bold text-sm border transition-colors active:scale-[0.98] cursor-pointer ${
                      me?.isReady
                        ? 'bg-[#00F5D4]/18 text-[#00F5D4] border-[#00F5D4]/50'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700'
                    }`}
                  >
                    {me?.isReady ? 'Bereit!' : 'Bereit melden'}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* ONLY the Host sees LobbySettingsPanel */}
          {isHost && (
            <div className="lg:col-span-7">
              <LobbySettingsPanel
                settings={room.settings}
                playerCount={room.players.length}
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

    const awards: Array<{
      id: string;
      title: string;
      player: PlayerInfo;
      detail: string;
      accentClass: string;
      icon: React.ReactNode;
    }> = [];

    const bestWordPlayer = room.players
      .filter((p) => p.bestSingleWord && p.bestSingleWord.points > 0)
      .sort((a, b) => (b.bestSingleWord?.points ?? 0) - (a.bestSingleWord?.points ?? 0))[0];
    if (bestWordPlayer?.bestSingleWord) {
      awards.push({
        id: 'deepest',
        title: 'Tiefster Fund',
        player: bestWordPlayer,
        detail: `${bestWordPlayer.bestSingleWord.word} · +${(bestWordPlayer.bestSingleWord.points * 10).toLocaleString('de-DE')} m`,
        accentClass: 'text-amber-300',
        icon: <Award className="w-4 h-4 text-amber-300 shrink-0" />,
      });
    }

    const bestStreakPlayer = room.players
      .filter((p) => (p.bestStreak ?? p.streak) >= 2)
      .sort((a, b) => (b.bestStreak ?? b.streak) - (a.bestStreak ?? a.streak))[0];
    if (bestStreakPlayer) {
      const streakVal = bestStreakPlayer.bestStreak ?? bestStreakPlayer.streak;
      awards.push({
        id: 'streak',
        title: 'Unaufhaltsam',
        player: bestStreakPlayer,
        detail: `${streakVal}× Treffer in Folge`,
        accentClass: 'text-[#00F5D4]',
        icon: <Flame className="w-4 h-4 text-[#00F5D4] shrink-0" />,
      });
    }

    const clutchPlayer = room.players
      .filter((p) => typeof p.closestSaveMs === 'number' && p.closestSaveMs < 3500)
      .sort((a, b) => (a.closestSaveMs ?? 99999) - (b.closestSaveMs ?? 99999))[0];
    if (clutchPlayer && typeof clutchPlayer.closestSaveMs === 'number') {
      const secText = Math.max(0.1, clutchPlayer.closestSaveMs / 1000)
        .toFixed(1)
        .replace('.', ',');
      awards.push({
        id: 'clutch',
        title: 'Nerven aus Stahl',
        player: clutchPlayer,
        detail: `${secText} s vor Ablauf`,
        accentClass: 'text-[#FF2A85]',
        icon: <Timer className="w-4 h-4 text-[#FF2A85] shrink-0" />,
      });
    }

    const jokerPlayer = room.players
      .filter((p) => (p.jokersUsedCount ?? 0) >= 1)
      .sort((a, b) => (b.jokersUsedCount ?? 0) - (a.jokersUsedCount ?? 0))[0];
    if (jokerPlayer) {
      const count = jokerPlayer.jokersUsedCount ?? 0;
      awards.push({
        id: 'tactician',
        title: 'Taktiker',
        player: jokerPlayer,
        detail: `${count} Joker eingesetzt`,
        accentClass: 'text-violet-300',
        icon: <Sparkles className="w-4 h-4 text-violet-300 shrink-0" />,
      });
    }

    return (
      <div className="max-w-4xl mx-auto w-full flex flex-col gap-6">
        <ConfettiBurst triggerKey={victoryBurstKey} variant="victory" />
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          className="bg-[#0B1022]/95 border border-[#00F5D4]/30 neon-card-cyan rounded-2xl p-8 flex flex-col items-center text-center gap-4"
        >
          <div className="flex items-center justify-center gap-3">
            {isTeamMode && room.winningTeam && room.teams ? (
              <div
                className="w-14 h-14 rounded-2xl border-2 flex items-center justify-center"
                style={{
                  borderColor: room.teams[room.winningTeam].color,
                  backgroundColor: `${room.teams[room.winningTeam].color}22`,
                  color: room.teams[room.winningTeam].color,
                }}
              >
                <Users className="w-7 h-7" />
              </div>
            ) : (
              winner && (
                <PlayerAvatar
                  name={winner.name}
                  color={winner.color}
                  avatar={winner.avatar}
                  customAvatarUrl={winner.customAvatarUrl}
                  equippedPet={winner.equippedPet}
                  avatarAnimation={winner.avatarAnimation}
                  avatarFrame={winner.avatarFrame}
                  showPet
                  size="lg"
                  glow
                />
              )
            )}
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center">
              <Trophy className="w-6 h-6 text-amber-300" />
            </div>
          </div>
          <div>
            <span className="text-xs font-semibold text-[#00F5D4]">
              {isTeamMode ? 'Teamrunde beendet' : 'Spiel beendet'} · {room.turnNumber} Züge
            </span>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-50 mt-1">
              {isTeamMode && room.winningTeam && room.teams
                ? `${room.teams[room.winningTeam].name} gewinnt!`
                : winner
                  ? `${winner.name} gewinnt!`
                  : 'Runde beendet'}
            </h1>
            {room.winReason === 'depth_reached' && targetDepthMeters > 0 && (
              <p className="text-xs font-semibold text-amber-300 mt-1.5">
                Ziel von {targetDepthMeters.toLocaleString('de-DE')} m erreicht!
              </p>
            )}
            {room.winReason === 'last_standing' && (
              <p className="text-xs font-semibold text-amber-300 mt-1.5">
                {isTeamMode ? 'Gegnerisches Team hat keine Leben mehr!' : 'Als Letztes übrig!'}
              </p>
            )}
            {isTeamMode && room.teams ? (
              <div className="grid grid-cols-2 gap-3 mt-4 max-w-md mx-auto">
                {(['A', 'B'] as TeamId[]).map((tid) => {
                  const t = room.teams![tid];
                  const isWin = room.winningTeam === tid;
                  return (
                    <div
                      key={tid}
                      className="rounded-xl bg-[#070B18] border px-4 py-3 text-left"
                      style={{ borderColor: isWin ? t.color : '#1E293B' }}
                    >
                      <div className="text-xs font-extrabold" style={{ color: t.color }}>
                        {t.name}
                      </div>
                      <div className="text-lg font-mono tabular-nums font-extrabold text-slate-50 mt-0.5">
                        {t.depthMeters.toLocaleString('de-DE')} m
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-[#FF2A85] flex items-center gap-1">
                        <Heart className="w-3 h-3 fill-current" />
                        {t.lives}/{t.maxLives} Leben
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              winner && (
                <p className="text-sm font-mono tabular-nums text-slate-300 mt-1">
                  {winner.depthMeters.toLocaleString('de-DE')} m · {winner.score} Pkt
                </p>
              )
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {isHost ? (
              <button
                type="button"
                onClick={() => onSendMessage({ type: 'restart_lobby' })}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#00F5D4] hover:bg-cyan-300 text-slate-950 font-extrabold text-sm transition-colors active:scale-[0.98] cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Neue Runde</span>
              </button>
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

        {awards.length > 0 && (
          <div
            className={`grid grid-cols-1 sm:grid-cols-2 ${
              awards.length >= 4 ? 'lg:grid-cols-4' : awards.length === 3 ? 'lg:grid-cols-3' : ''
            } gap-3`}
          >
            {awards.map((award) => (
              <div
                key={award.id}
                className="bg-[#0B1022]/90 border border-slate-800 rounded-2xl p-4 flex flex-col gap-2"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-400">
                  {award.icon}
                  <span>{award.title}</span>
                </div>
                <div className="flex items-center gap-2 min-w-0">
                  <PlayerAvatar
                    name={award.player.name}
                    color={award.player.color}
                    avatar={award.player.avatar}
                    customAvatarUrl={award.player.customAvatarUrl}
                    avatarFrame={award.player.avatarFrame}
                    size="sm"
                  />
                  <span className="text-sm font-bold text-slate-100 truncate">
                    {award.player.name}
                  </span>
                </div>
                <span className={`text-xs font-mono tabular-nums truncate ${award.accentClass}`}>
                  {award.detail}
                </span>
              </div>
            ))}
          </div>
        )}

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
                    <div className="flex items-center gap-2.5">
                      <PlayerAvatar
                        name={p.name}
                        color={p.color}
                        avatar={p.avatar}
                        customAvatarUrl={p.customAvatarUrl}
                        avatarFrame={p.avatarFrame}
                        size="sm"
                        glow={idx === 0}
                      />
                      <span>{p.name}</span>
                      {typeof p.level === 'number' && (
                        <span className="text-[11px] font-mono tabular-nums font-normal text-slate-400 shrink-0">
                          Lv. {p.level}
                        </span>
                      )}
                      {isTeamMode && p.team && (
                        <span
                          className="text-[10px] font-bold"
                          style={{ color: TEAM_META[p.team].color }}
                        >
                          {TEAM_META[p.team].name}
                        </span>
                      )}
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

  const minLenRequired = room.settings.minWordLength || 2;
  const trimmedLen = wordInput.replace(/\s+/g, ' ').trim().length;

  const activePreviewObj: TypingPreviewState | null =
    room.phase === 'PLAYING'
      ? isTeamMode
        ? liveTypingPreview &&
          liveTypingPreview.turnNumber === room.turnNumber &&
          liveTypingPreview.playerId !== room.myPlayerId
          ? liveTypingPreview
          : room.typingPreview &&
              room.typingPreview.turnNumber === room.turnNumber &&
              room.typingPreview.playerId !== room.myPlayerId
            ? room.typingPreview
            : null
        : room.activePlayerId
          ? liveTypingPreview &&
            liveTypingPreview.playerId === room.activePlayerId &&
            liveTypingPreview.turnNumber === room.turnNumber
            ? liveTypingPreview
            : room.typingPreview &&
                room.typingPreview.playerId === room.activePlayerId &&
                room.typingPreview.turnNumber === room.turnNumber
              ? room.typingPreview
              : null
          : null
      : null;

  const activePreviewText = activePreviewObj?.text ?? '';
  const previewSpeaker = activePreviewObj
    ? room.players.find((p) => p.id === activePreviewObj.playerId)
    : activePlayer;
  const activeTeamMeta = isTeamMode && room.activeTeam ? TEAM_META[room.activeTeam] : undefined;
  const previewSpeakerName =
    activePreviewObj?.playerName ||
    previewSpeaker?.name ||
    activeTeamMeta?.name ||
    'Nächster Zug';
  const teammatePreviewActive =
    isTeamMode &&
    isMyTurn &&
    Boolean(activePreviewObj) &&
    activePreviewText.trim().length > 0 &&
    previewSpeaker?.team === me?.team;

  const selectedTargetJoker = selectedTargetJokerId
    ? myJokers.find((j) => j.id === selectedTargetJokerId)
    : undefined;
  const selectedTargetList = selectedTargetJoker
    ? getEligibleJokerTargets(selectedTargetJoker.type)
    : [];
  const selectedTargetStyles = selectedTargetJoker
    ? JOKER_ACCENT_STYLES[JOKER_CATALOG[selectedTargetJoker.type].accent]
    : null;
  const activeJokerPopupStyles = jokerPopup ? JOKER_ACCENT_STYLES[jokerPopup.accent] : null;
  const activePreviewChars = Array.from(activePreviewText);
  const activePreviewPrefix = activePreviewChars.slice(0, -1).join('');
  const activePreviewLastChar =
    activePreviewChars.length > 0 ? activePreviewChars[activePreviewChars.length - 1] : '';
  const isBubbleUrgent = remainingMs <= 3000;
  const bubbleAccentColor = isFinalCheck
    ? '#FFB703'
    : isBubbleUrgent
      ? '#FF2A85'
      : isTeamMode
        ? activeTeamMeta?.color || '#FF2A85'
        : previewSpeaker?.color || '#FF2A85';

  return (
    <div className="max-w-6xl mx-auto w-full flex flex-col gap-3.5 sm:gap-5">
      <ConfettiBurst triggerKey={krillionBurstKey} variant="krillion" />

      {/* Brief non-blocking Joker Popup (never steals focus or blocks typing) */}
      <div
        aria-live="polite"
        aria-atomic="true"
        role="status"
        className="fixed top-16 sm:top-20 left-1/2 -translate-x-1/2 z-40 pointer-events-none px-4 w-full max-w-lg flex justify-center"
      >
        <AnimatePresence>
          {jokerPopup && activeJokerPopupStyles && (
            <motion.div
              key={jokerPopup.id}
              initial={{ opacity: 0, y: -22, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -14, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 460, damping: 30 }}
              className={`pointer-events-none select-none relative overflow-hidden rounded-2xl border backdrop-blur-md px-4 py-3 flex items-center gap-3.5 max-w-full ${activeJokerPopupStyles.popupCard}`}
            >
              <div
                className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${activeJokerPopupStyles.popupBadge}`}
              >
                {renderJokerIcon(jokerPopup.jokerType, `w-5 h-5 ${jokerIconAnimClass(jokerPopup.jokerType)}`)}
              </div>
              <div className="flex flex-col min-w-0 leading-tight pr-1">
                <span
                  className={`font-display text-sm sm:text-base font-extrabold tracking-wide ${activeJokerPopupStyles.popupTitle}`}
                >
                  {jokerPopup.title}
                </span>
                <span className="text-xs sm:text-[13px] font-medium text-slate-100/95 line-clamp-2 leading-snug mt-0.5">
                  {jokerPopup.subtitle}
                </span>
              </div>
              <div
                className={`absolute inset-x-0 bottom-0 h-[3px] animate-joker-bar ${activeJokerPopupStyles.popupBar}`}
                style={{ '--joker-pop-ms': `${jokerPopup.durationMs}ms` } as React.CSSProperties}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Prominent non-blocking center-screen Heart-Break Overlay on life loss */}
      <AnimatePresence>
        {heartBreak && (
          <motion.div
            key={heartBreak.id}
            aria-live="assertive"
            role="status"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-40 pointer-events-none select-none flex items-center justify-center px-4"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, heartBreak.isMe ? 0.65 : 0.35, 0] }}
              transition={{ duration: 0.9, ease: 'easeOut' }}
              className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(255,42,133,0.18)_0%,rgba(255,42,133,0.0)_45%,rgba(225,29,72,0.52)_100%)]"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.68, y: 12 }}
              animate={{ opacity: 1, scale: [0.68, 1.08, 1], y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: -10 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="relative flex flex-col items-center gap-2 rounded-3xl border border-[#FF2A85]/70 bg-[#1B0714]/92 backdrop-blur-md px-7 py-5 shadow-[0_24px_60px_-12px_rgba(255,42,133,0.65)] text-center"
            >
              <div className="w-16 h-16 rounded-2xl bg-[#FF2A85]/20 border border-[#FF2A85]/50 flex items-center justify-center text-[#FF2A85] animate-heart-break">
                {heartBreak.eliminated ? (
                  <Skull className="w-9 h-9" />
                ) : (
                  <HeartCrack className="w-9 h-9" />
                )}
              </div>
              <span className="font-display text-2xl sm:text-3xl font-black tracking-tight text-[#FF4D97]">
                {heartBreak.eliminated ? 'AUSGESCHIEDEN!' : '−1 HERZ!'}
              </span>
              <span className="text-sm font-semibold text-slate-100">
                {heartBreak.isMe
                  ? heartBreak.eliminated
                    ? isTeamMode
                      ? 'Dein Team ist raus!'
                      : 'Keine Leben mehr übrig!'
                    : isTeamMode
                      ? 'Dein Team verliert 1 Leben'
                      : 'Du verlierst 1 Leben'
                  : heartBreak.playerName}
              </span>
              {typeof heartBreak.remainingLives === 'number' && !heartBreak.eliminated && (
                <div className="flex items-center gap-1 mt-0.5 text-rose-300">
                  {Array.from({ length: Math.min(10, heartBreak.remainingLives) }).map((_, i) => (
                    <Heart key={i} className="w-3.5 h-3.5 fill-current" />
                  ))}
                  <span className="ml-1 text-xs font-mono font-bold tabular-nums text-rose-200">
                    noch {heartBreak.remainingLives}
                  </span>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Compact Calm HUD */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm font-semibold">
          <span className="text-slate-100 font-mono tabular-nums">
            Frage {room.currentRound}/{room.settings.totalRounds}
          </span>
          {targetDepthMeters > 0 && (
            <>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="text-slate-400 font-mono tabular-nums text-xs sm:text-sm">
                Ziel {targetDepthMeters.toLocaleString('de-DE')} m
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5">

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
              {canResumeCurrentPause && (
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

      {/* Interactive Team Scoreboard OR Solo Player Turn Cards Grid */}
      {isTeamMode && room.teams ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {(['A', 'B'] as TeamId[]).map((tid) => {
            const team = room.teams![tid];
            const isActiveTeam = room.phase === 'PLAYING' && room.activeTeam === tid;
            const isOwnTeam = me?.team === tid;
            const members = room.players.filter((p) => p.team === tid);
            const depthPct =
              targetDepthMeters > 0
                ? Math.min(100, Math.round((team.depthMeters / targetDepthMeters) * 100))
                : 0;
            return (
              <div
                key={tid}
                className="relative rounded-2xl p-4 border overflow-hidden transition-all"
                style={{
                  backgroundColor: isActiveTeam ? `${team.color}12` : 'rgba(11, 16, 34, 0.88)',
                  borderColor: isActiveTeam ? team.color : '#1E293B',
                  boxShadow: isActiveTeam ? `0 0 28px -10px ${team.color}66` : undefined,
                }}
              >
                {isActiveTeam && (
                  <div className="absolute inset-x-0 top-0 h-1 bg-slate-900">
                    <div
                      className="h-full transition-[width] duration-75 ease-linear"
                      style={{ width: `${progressPct}%`, backgroundColor: timerColor }}
                    />
                  </div>
                )}

                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-col gap-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className="text-base font-extrabold tracking-tight"
                        style={{ color: team.color }}
                      >
                        {team.name}
                      </span>
                      {isOwnTeam && (
                        <span className="text-[11px] font-semibold text-slate-400">(Dein Team)</span>
                      )}
                      {isActiveTeam && (
                        <span
                          className="text-[11px] font-extrabold tracking-wider"
                          style={{ color: team.color }}
                        >
                          {isOwnTeam ? 'IHR SEID DRAN!' : 'IST DRAN'}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {team.maxLives <= 6 ? (
                        Array.from({ length: team.maxLives }).map((_, i) => (
                          <Heart
                            key={i}
                            className={`w-4 h-4 ${
                              i < team.lives ? 'text-[#FF2A85] fill-current' : 'text-slate-700'
                            }`}
                          />
                        ))
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums font-bold text-[#FF2A85]">
                          <Heart className="w-3.5 h-3.5 fill-current" />
                          {team.lives}/{team.maxLives}
                        </span>
                      )}
                      {team.doublePointsActive && (
                        <span className="ml-2 text-[11px] font-bold text-amber-300">2× Tiefe</span>
                      )}
                      {team.extraTurnsOwed > 0 && (
                        <span className="ml-2 text-[11px] font-bold text-violet-300">2× dran</span>
                      )}
                      {team.timePenaltyMs > 0 && (
                        <span className="ml-2 text-[11px] font-bold text-fuchsia-300">−3s</span>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-xl font-extrabold font-mono tabular-nums text-slate-50">
                      {team.depthMeters.toLocaleString('de-DE')} m
                    </div>
                    {isOwnTeam && (room.phase === 'PLAYING' || room.phase === 'PAUSED') && (
                      <button
                        type="button"
                        disabled={room.phase !== 'PLAYING' || team.timeoutsRemaining <= 0}
                        onClick={() => onSendMessage({ type: 'team_timeout' })}
                        className={`mt-1 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                          room.phase === 'PLAYING' && team.timeoutsRemaining > 0
                            ? 'bg-amber-400/15 border-amber-400/50 text-amber-200 hover:bg-amber-400/25'
                            : 'bg-slate-900 border-slate-800 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        <Pause className="w-3 h-3" />
                        <span>
                          {team.timeoutsRemaining > 0 ? 'Auszeit (30s)' : 'Auszeit genutzt'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {targetDepthMeters > 0 && (
                  <div className="mt-3 w-full h-1.5 rounded-full bg-slate-900 overflow-hidden">
                    <div
                      className="h-full transition-all duration-300"
                      style={{ width: `${depthPct}%`, backgroundColor: team.color }}
                    />
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {members.map((m) => (
                    <div
                      key={m.id}
                      className="inline-flex items-center gap-1.5 text-xs text-slate-200"
                    >
                      <PlayerAvatar
                        name={m.name}
                        color={m.color}
                        avatar={m.avatar}
                        customAvatarUrl={m.customAvatarUrl}
                        equippedPet={m.equippedPet}
                        avatarAnimation={m.avatarAnimation}
                        avatarFrame={m.avatarFrame}
                        size="sm"
                      />
                      <span className={m.id === room.myPlayerId ? 'font-bold text-slate-50' : ''}>
                        {m.name}
                      </span>
                      {typeof m.level === 'number' && (
                        <span className="text-[10px] font-mono tabular-nums text-slate-400 shrink-0">
                          Lv. {m.level}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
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
                  <PlayerAvatar
                    name={p.name}
                    color={p.color}
                    avatar={p.avatar}
                    customAvatarUrl={p.customAvatarUrl}
                    equippedPet={p.equippedPet}
                    avatarAnimation={p.avatarAnimation}
                    avatarFrame={p.avatarFrame}
                    size="sm"
                    glow={isTurn}
                  />
                  <span className="text-sm font-bold text-slate-100 truncate">
                    {p.name}
                    {isMe && <span className="text-[11px] text-slate-400 ml-1">(Du)</span>}
                  </span>
                  {typeof p.level === 'number' && (
                    <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                      Lv. {p.level}
                    </span>
                  )}
                </div>
                <span className="text-xs font-mono tabular-nums font-bold text-[#00F5D4] shrink-0">
                  {p.depthMeters.toLocaleString('de-DE')} m
                </span>
              </div>

              {/* Hearts + Streak + Status */}
              <div className="flex items-center justify-between gap-2 mt-2.5">
                <div className="flex items-center gap-1 min-w-0">
                  {p.maxLives <= 5 ? (
                    Array.from({ length: p.maxLives }).map((_, i) => (
                      <motion.span
                        key={i}
                        animate={{ scale: i < p.lives ? 1 : 0.72 }}
                        transition={{ type: 'spring', stiffness: 400, damping: 20 }}
                        className={i < p.lives ? 'text-[#FF2A85]' : 'text-slate-700'}
                      >
                        <Heart className={`w-3.5 h-3.5 ${i < p.lives ? 'fill-current' : ''}`} />
                      </motion.span>
                    ))
                  ) : (
                    <div
                      className="flex items-center gap-1.5 min-w-0"
                      aria-label={`${p.lives} von ${p.maxLives} Leben`}
                    >
                      <Heart
                        className={`w-3.5 h-3.5 shrink-0 ${
                          p.lives > 0 ? 'text-[#FF2A85] fill-current' : 'text-slate-700'
                        }`}
                      />
                      <span
                        className={`text-[11px] font-mono tabular-nums font-bold shrink-0 ${
                          p.lives <= 1
                            ? 'text-[#FF2A85]'
                            : p.lives <= Math.ceil(p.maxLives / 3)
                              ? 'text-amber-300'
                              : 'text-slate-200'
                        }`}
                      >
                        {p.lives}/{p.maxLives}
                      </span>
                      <div className="w-12 sm:w-16 h-1.5 rounded-full bg-slate-800 overflow-hidden shrink-0">
                        <div
                          className={`h-full origin-left transition-transform duration-200 ${
                            p.lives <= 1
                              ? 'bg-[#FF2A85]'
                              : p.lives <= Math.ceil(p.maxLives / 3)
                                ? 'bg-amber-400'
                                : 'bg-[#FF2A85]'
                          }`}
                          style={{
                            transform: `scaleX(${Math.max(0, Math.min(1, p.lives / p.maxLives))})`,
                          }}
                        />
                      </div>
                    </div>
                  )}
                  {p.streak >= 2 && !p.eliminated && (
                    <span className="ml-1 inline-flex items-center gap-0.5 text-[10px] font-extrabold text-amber-300 font-mono tabular-nums shrink-0">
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
                        ? 'Zieh nach'
                        : 'Du bist dran'
                      : isFinalCheck
                        ? 'Zieht nach'
                        : 'Tippt…'}
                  </span>
                ) : needsFinalCheck ? (
                  <span className="text-[11px] font-semibold text-amber-400">Zieht nach</span>
                ) : p.lastWord ? (
                  <span className="text-[11px] text-slate-400 truncate max-w-[96px]">
                    {p.lastWord.word}
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-500">Wartet</span>
                )}
              </div>

              {!p.eliminated &&
                (p.isSafeThisRound ||
                  p.extraTurnsOwed > 0 ||
                  p.doublePointsActive ||
                  (p.timePenaltyMs ?? 0) > 0 ||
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
                    {(p.timePenaltyMs ?? 0) > 0 && (
                      <span className="inline-flex items-center gap-1 text-fuchsia-300">
                        <Hourglass className="w-3 h-3 shrink-0" />
                        −3s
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
      )}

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
          <div
            className={`relative rounded-3xl p-4 sm:p-7 flex flex-col gap-3.5 sm:gap-5 overflow-hidden border transition-colors ${
              isFinalCheck
                ? 'bg-[#12100E] border-amber-400/50'
                : isMyTurn
                  ? 'bg-[#091524] border-[#00F5D4]/50'
                  : 'bg-[#0B1022]/92 border-slate-800/80'
            }`}
          >
            {/* Floating rising score popup */}
            {scorePopup && (
              <div
                key={scorePopup.id}
                aria-hidden="true"
                className="pointer-events-none absolute top-4 right-24 sm:top-6 sm:right-28 z-20 flex flex-col items-end animate-score-float"
              >
                {scorePopup.isKrillion && (
                  <span className="text-xs font-bold text-amber-300">
                    Krillion!
                  </span>
                )}
                <span
                  className={`text-lg sm:text-2xl font-display font-extrabold font-mono tabular-nums ${getTierColor(scorePopup.tier)}`}
                >
                  {scorePopup.text}
                </span>
              </div>
            )}

            {/* Heart-break overlay is rendered centered at viewport level */}

            {/* Final-Check ("Nachziehen") Notice */}
            <AnimatePresence>
              {isFinalCheck && (
                <motion.div
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="rounded-2xl bg-amber-500/12 border border-amber-400/40 px-4 py-2 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-amber-200">
                    <Zap className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>
                      Letzte Chance — gib noch ein Wort ein, sonst verlierst du auch 1 Leben.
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

            {/* Quiet Inline Turn Status Line */}
            <AnimatePresence mode="wait">
              {room.lastTurnEvent && (
                <motion.div
                  key={room.lastTurnEvent.id}
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  className={`inline-flex flex-wrap items-center gap-1.5 text-xs font-medium ${
                    room.lastTurnEvent.type === 'accepted'
                      ? 'text-[#00F5D4]'
                      : room.lastTurnEvent.type === 'joker_used'
                        ? 'text-violet-300'
                        : room.lastTurnEvent.type === 'team_timeout'
                          ? 'text-amber-300'
                          : 'text-[#FF4D97]'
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
                  ) : room.lastTurnEvent.type === 'team_timeout' ? (
                    <>
                      <Pause className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {room.lastTurnEvent.message ||
                          `${room.lastTurnEvent.playerName} startet eine Team-Auszeit (30s).`}
                      </span>
                    </>
                  ) : (
                    <>
                      <Flame className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {room.lastTurnEvent.message ||
                          `${room.lastTurnEvent.playerName} ${
                            room.lastTurnEvent.type === 'eliminated'
                              ? 'ist ausgeschieden!'
                              : 'verliert 1 Leben!'
                          }`}
                      </span>
                    </>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Active Interactive Typing Zone */}
            {room.phase === 'PAUSED' ? (
              <div className="rounded-2xl bg-amber-500/12 border border-amber-400/40 p-4 flex flex-wrap items-center justify-between gap-3 text-sm text-amber-100">
                <div className="flex items-center gap-3">
                  <Pause className="w-5 h-5 text-amber-300 shrink-0" />
                  <div>
                    {room.teamTimeoutEndsAt ? (
                      <>
                        <div className="font-extrabold">
                          Team-Auszeit
                          {room.teamTimeoutByTeam
                            ? ` · ${TEAM_META[room.teamTimeoutByTeam].name}`
                            : ''}
                        </div>
                        <div className="text-xs text-amber-200/90 font-mono tabular-nums">
                          Geht automatisch weiter in {Math.ceil(teamTimeoutRemainingMs / 1000)}s
                        </div>
                      </>
                    ) : (
                      <span className="font-bold">Spiel pausiert</span>
                    )}
                  </div>
                </div>
                {canResumeCurrentPause && (
                  <button
                    type="button"
                    onClick={() => onSendMessage({ type: 'resume_game' })}
                    className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs transition-colors"
                  >
                    Jetzt fortsetzen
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
                className="flex flex-col gap-2"
              >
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
                        ? 'Letzte Chance — Begriff + Enter…'
                        : isTeamMode
                          ? 'Team-Zug: erste gültige Antwort zählt…'
                          : 'Wort oder Begriff + Enter…'
                    }
                    className={`flex-1 min-w-0 rounded-2xl bg-[#070B18] border-2 px-4 py-4 text-lg sm:text-xl font-bold text-slate-50 placeholder:text-slate-500 placeholder:font-normal focus:outline-none transition-colors ${
                      isFinalCheck
                        ? 'border-amber-400/75 focus:border-amber-300'
                        : 'border-[#00F5D4]/70 focus:border-[#00F5D4]'
                    }`}
                  />
                  <button
                    type="submit"
                    className={`px-5 sm:px-6 py-4 rounded-2xl font-extrabold text-sm flex items-center gap-2 shrink-0 transition-colors active:scale-[0.98] cursor-pointer ${
                      isFinalCheck
                        ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                        : 'bg-[#00F5D4] hover:bg-cyan-300 text-slate-950'
                    }`}
                  >
                    <Send className="w-4 h-4" />
                    <span className="hidden sm:inline">Enter</span>
                  </button>
                </div>

                {trimmedLen > 0 && trimmedLen < minLenRequired && !localRejection && (
                  <span className="text-xs text-slate-400 font-mono tabular-nums px-1">
                    {trimmedLen}/{minLenRequired} Zeichen
                  </span>
                )}

                {localRejection ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#FF2A85] font-semibold">
                    <span>{localRejection} (Weiter tippen!)</span>
                  </div>
                ) : pendingWord && showPendingSpinner ? (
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
                {teammatePreviewActive && (
                  <div className="flex items-center gap-2 text-xs text-slate-300 px-1">
                    <span
                      className="w-2 h-2 rounded-full animate-pulse shrink-0"
                      style={{ backgroundColor: previewSpeaker?.color || '#00F5D4' }}
                    />
                    <span className="text-slate-400 truncate">
                      Teammitglied <strong className="text-slate-100">{previewSpeakerName}</strong>{' '}
                      tippt:{' '}
                      <span className="font-mono text-[#00F5D4]">{activePreviewText}</span>
                    </span>
                  </div>
                )}
              </motion.form>
            ) : (
              /* Upgraded Live Thought Bubble ("Gedankenblase") while another player types */
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3 px-0.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0 animate-pulse"
                      style={{ backgroundColor: bubbleAccentColor }}
                    />
                    <span className="truncate">
                      {isTeamMode && activeTeamMeta
                        ? activePreviewText.trim().length > 0
                          ? `${previewSpeakerName} (${activeTeamMeta.name}) tippt...`
                          : isBubbleUrgent
                            ? `${activeTeamMeta.name} – wird knapp!`
                            : `${activeTeamMeta.name} überlegt...`
                        : activePlayer
                          ? isFinalCheck
                            ? `${activePlayer.name} muss noch nachziehen`
                            : activePreviewText.trim().length > 0
                              ? `${activePlayer.name} tippt...`
                              : isBubbleUrgent
                                ? `${activePlayer.name} – wird knapp!`
                                : `${activePlayer.name} überlegt...`
                          : 'Nächster Zug...'}
                    </span>
                    {(activePlayer?.extraTurnsOwed ?? 0) > 0 && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-violet-300 shrink-0">
                        <Repeat2 className="w-3 h-3" />
                        2× dran
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-end gap-2.5 sm:gap-3.5 pt-1 pb-0.5">
                  <div className="shrink-0 mb-0.5">
                    <PlayerAvatar
                      name={previewSpeaker?.name || activeTeamMeta?.name || '?'}
                      color={previewSpeaker?.color || activeTeamMeta?.color || '#FF2A85'}
                      avatar={previewSpeaker?.avatar}
                      customAvatarUrl={previewSpeaker?.customAvatarUrl}
                      equippedPet={previewSpeaker?.equippedPet}
                      avatarAnimation={previewSpeaker?.avatarAnimation}
                      avatarFrame={previewSpeaker?.avatarFrame}
                      showPet
                      size="lg"
                    />
                  </div>

                  {/* Bobbing thought-bubble pearls */}
                  <div className="flex items-end gap-1.5 pb-2 shrink-0" aria-hidden="true">
                    <span
                      className="w-2 h-2 rounded-full bg-[#0F1B33] border animate-thought-bob"
                      style={{ borderColor: `${bubbleAccentColor}80` }}
                    />
                    <span
                      className="w-3 h-3 rounded-full bg-[#0F1B33] border mb-1.5 animate-thought-bob-delayed-1"
                      style={{ borderColor: `${bubbleAccentColor}90` }}
                    />
                    <span
                      className="w-3.5 h-3.5 rounded-full bg-[#11203D] border mb-3 animate-thought-bob-delayed-2"
                      style={{ borderColor: `${bubbleAccentColor}aa` }}
                    />
                  </div>

                  {/* Clean crisp hairline thought bubble */}
                  <div
                    className="flex-1 min-w-0"
                    aria-live="polite"
                    aria-label={
                      activePlayer ? `Gedankenblase von ${activePlayer.name}` : 'Gedankenblase'
                    }
                  >
                    <div
                      className="min-h-[64px] sm:min-h-[72px] rounded-3xl rounded-bl-xl bg-[#0F1B33] border px-5 py-3.5 flex items-center justify-between gap-3 transition-colors duration-200"
                      style={{ borderColor: `${bubbleAccentColor}80` }}
                    >

                      {activePreviewText.length > 0 ? (
                        <p className="relative z-10 text-xl sm:text-2xl font-display font-extrabold text-slate-50 break-words leading-snug tracking-wide min-w-0">
                          <span>{activePreviewPrefix}</span>
                          {activePreviewLastChar && (
                            <motion.span
                              key={`${activePreviewChars.length}-${activePreviewLastChar}`}
                              initial={{ opacity: 0.4, scale: 1.28, y: 3 }}
                              animate={{ opacity: 1, scale: 1, y: 0 }}
                              transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                              className="inline-block whitespace-pre"
                              style={{ color: bubbleAccentColor }}
                            >
                              {activePreviewLastChar}
                            </motion.span>
                          )}
                          <span
                            aria-hidden="true"
                            className="inline-block w-[2.5px] h-6 ml-0.5 align-middle rounded-full animate-cursor-blink"
                            style={{ backgroundColor: bubbleAccentColor }}
                          />
                        </p>
                      ) : (
                        <div className="relative z-10 flex items-center gap-3 min-w-0">
                          <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
                            <span
                              className="w-2 h-2 rounded-full animate-thought-dot"
                              style={{ backgroundColor: bubbleAccentColor, animationDelay: '0ms' }}
                            />
                            <span
                              className="w-2 h-2 rounded-full animate-thought-dot"
                              style={{ backgroundColor: bubbleAccentColor, animationDelay: '160ms' }}
                            />
                            <span
                              className="w-2 h-2 rounded-full animate-thought-dot"
                              style={{ backgroundColor: bubbleAccentColor, animationDelay: '320ms' }}
                            />
                          </div>
                          <p className="text-sm sm:text-base italic text-slate-300/90 truncate">
                            {remainingMs <= 2500
                              ? 'oh oh, gleich läuft die Zeit ab!'
                              : isFinalCheck
                                ? 'sucht fieberhaft nach einem letzten Wort...'
                                : (activePlayer?.wrongAttemptsThisRound ?? 0) >= 2
                                  ? 'hmm, nächster Versuch...'
                                  : (activePlayer?.wrongAttemptsThisRound ?? 0) === 1
                                    ? 'knapp daneben – grübelt weiter...'
                                    : 'grübelt noch...'}
                          </p>
                        </div>
                      )}

                      {activePreviewText.trim().length > 0 && (
                        <span className="relative z-10 hidden sm:inline text-[11px] font-mono tabular-nums text-slate-400/80 shrink-0 self-end">
                          {activePreviewText.trim().length}
                        </span>
                      )}
                    </div>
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
                      (me?.extraTurnsOwed ?? 0) > 0 ||
                      (me?.timePenaltyMs ?? 0) > 0) && (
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
                        {(me?.timePenaltyMs ?? 0) > 0 && (
                          <span className="inline-flex items-center gap-1 text-fuchsia-300">
                            <Hourglass className="w-3 h-3" />
                            −3s im nächsten Zug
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
                        const isSelected = selectedTargetJokerId === joker.id;
                        const styles = JOKER_ACCENT_STYLES[def.accent];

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

                  {selectedTargetJoker && selectedTargetStyles && selectedTargetList.length > 0 && (
                    <div
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') setSelectedTargetJokerId(null);
                      }}
                      className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center gap-2 ${selectedTargetStyles.picker}`}
                    >
                      <span className={`text-xs font-semibold mr-1 ${selectedTargetStyles.pickerTitle}`}>
                        {getTargetPickerHeading(selectedTargetJoker.type)}
                      </span>
                      {selectedTargetList.map((target) => (
                        <button
                          key={target.id}
                          type="button"
                          onClick={() => handleConfirmJokerTarget(target.id)}
                          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0B1022] border text-xs font-bold text-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 ${selectedTargetStyles.pickerBtn}`}
                        >
                          <PlayerAvatar
                            name={target.name}
                            color={target.color}
                            avatar={target.avatar}
                            customAvatarUrl={target.customAvatarUrl}
                            size="xs"
                          />
                          <span>{target.name}</span>
                          {selectedTargetJoker.type === 'point_steal' && (
                            <span className="text-[10px] font-mono tabular-nums text-amber-300/90">
                              {target.depthMeters.toLocaleString('de-DE')} m
                            </span>
                          )}
                          {selectedTargetJoker.type === 'joker_heist' && (
                            <span className="text-[10px] font-mono tabular-nums text-violet-300/90">
                              {target.jokerCount} Joker
                            </span>
                          )}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setSelectedTargetJokerId(null)}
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
            {(room.usedWordsInRound.length > 0 || room.inkBlinded) && (
              <div className="pt-3 border-t border-slate-800/80 flex flex-col gap-2">
                {room.inkBlinded && (
                  <div className="rounded-xl bg-indigo-950/60 border border-indigo-400/45 px-3 py-2 flex items-center gap-2 text-xs font-semibold text-indigo-200">
                    <CloudFog className="w-4 h-4 text-indigo-300 shrink-0" />
                    <span>Tintenwolke! Bereits genannte Wörter sind diesen Zug verdeckt.</span>
                  </div>
                )}
                {room.usedWordsInRound.length > 0 && (
                  <>
                    <span className="text-xs text-slate-400">
                      Schon genannt ({room.usedWordsInRound.length}):
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <AnimatePresence>
                        {room.usedWordsInRound.map((entry, idx) => (
                          <motion.div
                            key={`${room.inkBlinded ? 'ink' : entry.word}-${idx}`}
                            initial={{ opacity: 0, scale: 0.85 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ duration: 0.14 }}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs ${
                              room.inkBlinded
                                ? 'bg-indigo-950/50 border-indigo-500/35 select-none'
                                : 'bg-[#070B18] border-slate-800'
                            }`}
                          >
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{ backgroundColor: room.inkBlinded ? '#818CF8' : entry.playerColor }}
                            />
                            <span
                              className={`font-semibold ${
                                room.inkBlinded ? 'text-indigo-300/80 tracking-widest' : 'text-slate-100'
                              }`}
                            >
                              {room.inkBlinded ? '••••' : entry.word}
                            </span>
                            <span className={`font-mono font-bold ${getTierColor(entry.tier)}`}>
                              +{entry.points}
                            </span>
                          </motion.div>
                        ))}
                      </AnimatePresence>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )
      )}

      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={() => setShowDepth((v) => !v)}
          className="self-start inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors cursor-pointer px-1"
        >
          {showDepth ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{showDepth ? 'Tauchprofil ausblenden' : 'Tauchprofil anzeigen'}</span>
        </button>
        {showDepth && (
          <DepthVisualizer
            players={room.players}
            myPlayerId={room.myPlayerId}
            totalRounds={room.settings.totalRounds}
            targetDepthMeters={targetDepthMeters}
          />
        )}
      </div>
    </div>
  );
};

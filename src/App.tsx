import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Compass,
  Gift,
  Heart,
  Lock,
  LogIn,
  Mail,
  Plus,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import backdropImg from './assets/images/abyss_ocean_backdrop_1797245063867.jpg';
import emblemImg from './assets/images/krill_diver_emblem_1797245067554.jpg';
import { OceanAtmosphere } from './components/OceanAtmosphere.tsx';
import { PWAInstallButton, OfflineIndicator } from './components/PWAInstallButton.tsx';
import { PlayerAvatar } from './components/PlayerAvatar.tsx';
import type { PassSubTab } from './components/PassAndWheelView.tsx';
import { useAuthAndSocial } from './hooks/useAuthAndSocial.ts';
import { useGameSocket } from './hooks/useGameSocket.ts';
import { BATTLE_PASS_TIERS } from './shared/progression.ts';
import type { FriendSummary } from './shared/types.ts';
import { soundFX } from './utils/sound.ts';

const GameArena = lazy(() =>
  import('./components/GameArena.tsx').then((m) => ({ default: m.GameArena }))
);
const PublicRoomsView = lazy(() =>
  import('./components/PublicRoomsAndStats.tsx').then((m) => ({ default: m.PublicRoomsView }))
);
const LeaderboardView = lazy(() =>
  import('./components/PublicRoomsAndStats.tsx').then((m) => ({ default: m.LeaderboardView }))
);
const RulesView = lazy(() =>
  import('./components/PublicRoomsAndStats.tsx').then((m) => ({ default: m.RulesView }))
);
const AuthAndProfileView = lazy(() =>
  import('./components/AuthAndProfileView.tsx').then((m) => ({ default: m.AuthAndProfileView }))
);
const FriendsView = lazy(() =>
  import('./components/FriendsView.tsx').then((m) => ({ default: m.FriendsView }))
);
const PassAndWheelView = lazy(() =>
  import('./components/PassAndWheelView.tsx').then((m) => ({ default: m.PassAndWheelView }))
);
const PracticeView = lazy(() =>
  import('./components/PracticeView.tsx').then((m) => ({ default: m.PracticeView }))
);

type ActiveTab =
  | 'play'
  | 'practice'
  | 'public'
  | 'leaderboard'
  | 'pass'
  | 'friends'
  | 'rules'
  | 'profile';

type TopNavId = 'play' | 'practice' | 'public' | 'pass' | 'friends';

const NAV_ITEMS: Array<{ id: TopNavId; label: string }> = [
  { id: 'play', label: 'Spielen' },
  { id: 'practice', label: 'Üben' },
  { id: 'public', label: 'Räume' },
  { id: 'pass', label: 'Pass' },
  { id: 'friends', label: 'Freunde' },
];

const ROOMS_HUB_TABS: Array<{ id: 'public' | 'leaderboard' | 'rules'; label: string }> = [
  { id: 'public', label: 'Öffentliche Räume' },
  { id: 'leaderboard', label: 'Rekorde' },
  { id: 'rules', label: 'Regeln' },
];

const MUTED_STORAGE_KEY = 'krilltiefe_muted';

function getInitialMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(MUTED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export default function App() {
  const {
    authToken,
    account,
    social,
    authLoading,
    authError,
    pendingCount,
    clearError,
    register,
    login,
    logout,
    deleteAccount,
    refreshMe,
    refreshSocial,
    updateProfile,
    uploadAvatarFile,
    removeAvatar,
    searchUsers,
    sendFriendRequest,
    respondFriendRequest,
    cancelFriendRequest,
    removeFriend,
    sendInvite,
    respondInvite,
    scratchTicket,
    spinWheel,
    claimQuest,
    claimBattlePassTier,
  } = useAuthAndSocial();

  const {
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
    lastWordFeedback,
    toasts,
    serverOffsetMs,
    createRoom,
    joinRoom,
    leaveRoom,
    sendMessage,
    pushToast,
  } = useGameSocket({ authToken });

  const [tab, setTab] = useState<ActiveTab>('play');
  const [passSubTab, setPassSubTab] = useState<PassSubTab>('pass');
  const [nameInput, setNameInput] = useState(playerName || '');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [createPrivate, setCreatePrivate] = useState(true);
  const [muted, setMuted] = useState<boolean>(() => {
    const initial = getInitialMuted();
    soundFX.muted = initial;
    return initial;
  });
  const [emblemBroken, setEmblemBroken] = useState(false);
  const [backdropBroken, setBackdropBroken] = useState(false);
  const [inviteHandled, setInviteHandled] = useState(false);

  const invitePrefilledRef = useRef(false);
  const lastAccountIdRef = useRef<string | null>(null);
  const lastRoomSyncSigRef = useRef<string>('');
  const pendingDuelFriendRef = useRef<{ friend: FriendSummary; at: number } | null>(null);
  const prevUnscratchedRef = useRef<number>(0);
  const prevTabRef = useRef<ActiveTab>(tab);
  const matchRefreshTimersRef = useRef<number[]>([]);

  useEffect(() => {
    soundFX.muted = muted;
  }, [muted]);

  useEffect(() => {
    return () => {
      for (const id of matchRefreshTimersRef.current) {
        window.clearTimeout(id);
      }
      matchRefreshTimersRef.current = [];
    };
  }, []);

  useEffect(() => {
    const prev = prevTabRef.current;
    prevTabRef.current = tab;
    if (prev === tab || !authToken || roomState) return;
    if (tab === 'friends') {
      void refreshSocial();
    } else if (tab === 'profile' || tab === 'pass') {
      void refreshMe();
    }
  }, [authToken, refreshMe, refreshSocial, roomState, tab]);

  // Sync account name/color/avatar when logging in or updating profile
  useEffect(() => {
    if (!account) {
      lastAccountIdRef.current = null;
      prevUnscratchedRef.current = 0;
      return;
    }
    const unscratched = account.scratchTickets.filter((t) => !t.scratched).length;
    if (lastAccountIdRef.current === account.id && unscratched > prevUnscratchedRef.current) {
      pushToast('Neues Rubbellos im Profil freigeschaltet!', 'success');
    }
    prevUnscratchedRef.current = unscratched;

    if (lastAccountIdRef.current !== account.id) {
      lastAccountIdRef.current = account.id;
      setNameInput(account.displayName);
      setPlayerName(account.displayName);
      setPlayerProfile({ color: account.color, avatar: account.avatar });
    } else {
      setPlayerName(account.displayName);
      setNameInput(account.displayName);
      setPlayerProfile({ color: account.color, avatar: account.avatar });
    }
  }, [account, pushToast, setPlayerName, setPlayerProfile]);

  // Propagate verified account cosmetics into active room whenever account changes
  useEffect(() => {
    if (!roomState || !account || !authToken) {
      lastRoomSyncSigRef.current = '';
      return;
    }
    const sig = [
      roomState.code,
      account.id,
      account.displayName,
      account.color,
      account.avatar,
      account.useCustomAvatar ? account.customAvatarUrl ?? '' : '',
      account.equippedPet ?? '',
      account.avatarAnimation ?? '',
      account.avatarFrame ?? '',
      String(account.showLevelInGame),
      String(account.level),
    ].join('|');
    if (sig === lastRoomSyncSigRef.current) return;
    lastRoomSyncSigRef.current = sig;
    sendMessage({
      type: 'update_profile',
      name: account.displayName,
      color: account.color,
      avatar: account.avatar,
      authToken,
    });
  }, [account, authToken, roomState, sendMessage]);

  // Dispatch pending 1v1 duel invite once private room is created
  useEffect(() => {
    const pending = pendingDuelFriendRef.current;
    if (!pending || !roomState?.code) return;
    pendingDuelFriendRef.current = null;
    if (Date.now() - pending.at > 15_000) return;
    const target = pending.friend;
    void sendInvite(target.id, roomState.code, 'duel_1v1').then((res) => {
      if (res.ok) {
        pushToast(`1v1-Einladung an ${target.displayName} gesendet!`, 'success');
      } else {
        pushToast(res.error || '1v1-Einladung fehlgeschlagen.', 'error');
      }
    });
  }, [pushToast, roomState?.code, sendInvite]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam && !inviteHandled) {
      const clean = roomParam.trim().toUpperCase().slice(0, 8);
      if (!invitePrefilledRef.current) {
        invitePrefilledRef.current = true;
        setJoinCodeInput(clean);
        setTab('play');
      }
      if (connected && playerName.trim() && !roomState) {
        setInviteHandled(true);
        joinRoom(clean, playerName.trim());
      }
    }
  }, [connected, inviteHandled, joinRoom, playerName, roomState]);

  const toggleSound = () => {
    const next = !muted;
    setMuted(next);
    soundFX.muted = next;
    try {
      window.localStorage.setItem(MUTED_STORAGE_KEY, next ? '1' : '0');
    } catch {}
  };

  const handleCreateRoom = (e?: React.FormEvent) => {
    e?.preventDefault();
    pendingDuelFriendRef.current = null;
    const cleanName = nameInput.trim() || account?.displayName || 'Spieler 1';
    setPlayerName(cleanName);
    createRoom(cleanName, { isPublic: !createPrivate });
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    pendingDuelFriendRef.current = null;
    const cleanName = nameInput.trim() || account?.displayName || 'Spieler';
    setPlayerName(cleanName);
    setInviteHandled(true);
    joinRoom(joinCodeInput, cleanName);
  };

  const handleJoinFromPublic = (code: string, preferredName: string) => {
    pendingDuelFriendRef.current = null;
    const cleanName = nameInput.trim() || account?.displayName || preferredName || 'Spieler';
    setPlayerName(cleanName);
    joinRoom(code, cleanName);
    setTab('play');
  };

  const handleChallengeFriend = useCallback(
    (friend: FriendSummary) => {
      if (!connected) {
        pushToast('Keine Verbindung zum Server.', 'error');
        return;
      }
      const cleanName = account?.displayName || nameInput.trim() || 'Spieler 1';
      pendingDuelFriendRef.current = { friend, at: Date.now() };
      setTab('play');
      createRoom(cleanName, { isPublic: false, maxPlayers: 2, teamMode: false });
    },
    [account?.displayName, connected, createRoom, nameInput, pushToast]
  );

  const handleInviteFriendToRoom = useCallback(
    async (friendId: string) => {
      if (!roomState?.code) return;
      const res = await sendInvite(friendId, roomState.code, 'lobby');
      if (res.ok) {
        pushToast('Lobby-Einladung gesendet!', 'success');
      } else {
        pushToast(res.error || 'Einladung fehlgeschlagen.', 'error');
      }
    },
    [pushToast, roomState?.code, sendInvite]
  );

  const handleRespondInvite = useCallback(
    async (inviteId: string, accept: boolean) => {
      const res = await respondInvite(inviteId, accept);
      if (!res.ok) {
        pushToast(res.error || 'Einladung konnte nicht verarbeitet werden.', 'error');
        return;
      }
      if (accept && res.data?.roomCode) {
        const cleanName = account?.displayName || nameInput.trim() || 'Spieler';
        setTab('play');
        joinRoom(res.data.roomCode, cleanName);
      }
    },
    [account?.displayName, joinRoom, nameInput, pushToast, respondInvite]
  );

  const handleMatchFinished = useCallback(() => {
    if (!authToken) return;
    for (const id of matchRefreshTimersRef.current) {
      window.clearTimeout(id);
    }
    const refresh = () => {
      void refreshMe();
      void refreshSocial();
    };
    matchRefreshTimersRef.current = [
      window.setTimeout(refresh, 700),
      window.setTimeout(refresh, 2400),
    ];
  }, [authToken, refreshMe, refreshSocial]);

  const handleLogout = useCallback(async () => {
    await logout();
    pushToast('Abgemeldet.', 'info');
  }, [logout, pushToast]);

  const handleDeleteAccount = useCallback(
    async (password: string) => {
      const res = await deleteAccount(password);
      if (res.ok) {
        pushToast('Konto wurde gelöscht.', 'info');
      }
      return res;
    },
    [deleteAccount, pushToast]
  );

  const leadDepth = roomState
    ? roomState.settings.teamMode && roomState.teams
      ? Math.max(roomState.teams.A.depthMeters, roomState.teams.B.depthMeters)
      : roomState.players.reduce((max, p) => Math.max(max, p.depthMeters), 0)
    : 0;
  const targetDepth = roomState?.settings.targetDepthMeters ?? 20000;
  const openPass = useCallback((sub: PassSubTab = 'pass') => {
    setPassSubTab(sub);
    setTab('pass');
  }, []);

  const unscratchedCount = account
    ? account.scratchTickets.filter((t) => !t.scratched).length
    : 0;
  const passBadgeCount = account
    ? account.quests.filter((q) => !q.claimed && q.progress >= q.target).length +
      BATTLE_PASS_TIERS.filter(
        (t) => account.level >= t.tier && !account.claimedBattlePassTiers.includes(t.tier)
      ).length +
      (account.canSpinWheelToday ? 1 : 0)
    : 0;
  const isRoomsHub = tab === 'public' || tab === 'leaderboard' || tab === 'rules';
  const isNavActive = (id: TopNavId) => (id === 'public' ? isRoomsHub : tab === id);
  const topInvite =
    account && !roomState && tab !== 'friends' ? social?.incomingInvites[0] : undefined;

  return (
    <div className="relative min-h-screen flex flex-col bg-transparent text-slate-100">
      <OceanAtmosphere depthMeters={leadDepth} targetDepthMeters={targetDepth} />

      {/* Clean 3-Zone Top Bar */}
      <header className="border-b border-slate-800/80 bg-[#050814]/90 sticky top-0 z-40 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => setTab('play')}
            className="text-xl font-extrabold tracking-tight text-slate-50 whitespace-nowrap shrink-0 hover:text-[#00F5D4] transition-colors"
          >
            KrillTiefe
          </button>

          {!roomState && (
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors hover:text-slate-100 ${
                    isNavActive(item.id) ? 'text-[#00F5D4] underline underline-offset-8' : ''
                  }`}
                >
                  <span>{item.label}</span>
                  {item.id === 'pass' && passBadgeCount > 0 && (
                    <span className="font-mono tabular-nums text-[11px] font-extrabold text-amber-300">
                      {passBadgeCount}
                    </span>
                  )}
                  {item.id === 'friends' && pendingCount > 0 && (
                    <span className="font-mono tabular-nums text-[11px] font-extrabold text-[#FF2A85]">
                      {pendingCount}
                    </span>
                  )}
                </button>
              ))}
            </nav>
          )}

          <div className="flex items-center shrink-0">
            {roomState ? (
              <button
                type="button"
                onClick={toggleSound}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                {muted ? (
                  <VolumeX className="w-4 h-4 text-slate-400" />
                ) : (
                  <Volume2 className="w-4 h-4 text-[#00F5D4]" />
                )}
                <span>{muted ? 'Stumm' : 'Ton'}</span>
              </button>
            ) : account ? (
              <button
                type="button"
                onClick={() => setTab('profile')}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'profile'
                    ? 'bg-[#00F5D4]/15 border-[#00F5D4]/60 text-[#00F5D4]'
                    : 'bg-[#0B1022] border-slate-700 hover:border-slate-500 text-slate-100'
                }`}
              >
                <PlayerAvatar
                  name={account.displayName}
                  color={account.color}
                  avatar={account.avatar}
                  customAvatarUrl={account.useCustomAvatar ? account.customAvatarUrl : undefined}
                  avatarFrame={account.avatarFrame}
                  size="sm"
                />
                <span className="max-w-[110px] truncate">{account.displayName}</span>
                {unscratchedCount > 0 && (
                  <span
                    title={`${unscratchedCount} offene Rubbellose`}
                    className="inline-flex items-center gap-0.5 text-amber-300 font-mono tabular-nums"
                  >
                    <Gift className="w-3.5 h-3.5" />
                    {unscratchedCount}
                  </span>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setTab('profile')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#00F5D4] hover:bg-cyan-300 text-slate-950 font-extrabold text-xs transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Anmelden</span>
              </button>
            )}
          </div>
        </div>

        {!roomState && (
          <div className="md:hidden flex items-center gap-4 px-4 pb-2.5 overflow-x-auto text-xs font-medium text-slate-400 border-t border-slate-800/60 pt-2">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                  isNavActive(item.id) ? 'text-[#00F5D4] font-bold' : 'text-slate-400'
                }`}
              >
                <span>{item.label}</span>
                {item.id === 'pass' && passBadgeCount > 0 && (
                  <span className="font-mono tabular-nums text-[10px] font-extrabold text-amber-300">
                    {passBadgeCount}
                  </span>
                )}
                {item.id === 'friends' && pendingCount > 0 && (
                  <span className="font-mono tabular-nums text-[10px] font-extrabold text-[#FF2A85]">
                    {pendingCount}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </header>

      {topInvite && (
        <div className="bg-[#0C1D2E]/95 border-b border-[#00F5D4]/30 px-4 py-2.5">
          <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-cyan-100 min-w-0">
              <Mail className="w-4 h-4 text-[#00F5D4] shrink-0" />
              <span className="truncate">
                <strong>{topInvite.from.displayName}</strong>{' '}
                {topInvite.kind === 'duel_1v1'
                  ? 'fordert dich zum 1v1 heraus'
                  : 'lädt dich in eine Lobby ein'}{' '}
                (<span className="font-mono text-[#00F5D4]">{topInvite.roomCode}</span>)
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleRespondInvite(topInvite.id, true)}
                className="px-3 py-1 rounded-lg bg-[#00F5D4] hover:bg-cyan-300 text-slate-950 font-extrabold"
              >
                Beitreten
              </button>
              <button
                type="button"
                onClick={() => void handleRespondInvite(topInvite.id, false)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold"
              >
                Ablehnen
              </button>
            </div>
          </div>
        </div>
      )}

      {reconnecting && (
        <div className="bg-amber-500/15 border-b border-amber-500/30 text-amber-200 text-xs py-2 px-4 text-center">
          Verbinde neu...
        </div>
      )}

      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-xs w-full px-4 sm:px-0 pointer-events-none">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`pointer-events-auto rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-lg backdrop-blur-sm ${
                t.kind === 'error'
                  ? 'bg-rose-950/95 border-[#FF2A85]/50 text-rose-100'
                  : t.kind === 'warning'
                    ? 'bg-amber-950/95 border-amber-500/50 text-amber-100'
                    : t.kind === 'success'
                      ? 'bg-teal-950/95 border-[#00F5D4]/50 text-teal-100'
                      : 'bg-[#0B1022]/95 border-slate-700 text-slate-100'
              }`}
            >
              {t.message}
            </div>
          ))}
        </div>
      )}

      <main className="flex-1 px-4 sm:px-6 py-5 sm:py-8">
        {!roomState && isRoomsHub && (
          <div className="max-w-5xl mx-auto w-full mb-5 flex items-center gap-6 border-b border-slate-800 text-sm font-semibold overflow-x-auto">
            {ROOMS_HUB_TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`pb-3 whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                  tab === item.id
                    ? 'border-[#00F5D4] text-[#00F5D4]'
                    : 'border-transparent text-slate-400 hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}

        {roomState ? (
          <Suspense
            fallback={
              <div className="max-w-4xl mx-auto py-16 text-center text-xs text-slate-400">
                Arena wird geladen...
              </div>
            }
          >
            <GameArena
              room={roomState}
              transport={transport}
              liveTypingPreview={liveTypingPreview}
              playerColor={playerColor}
              playerAvatar={playerAvatar}
              serverOffsetMs={serverOffsetMs}
              lastWordFeedback={lastWordFeedback}
              onSendMessage={sendMessage}
              onUpdateName={setPlayerName}
              onUpdateProfile={setPlayerProfile}
              onLeaveRoom={leaveRoom}
              onNotify={pushToast}
              account={account}
              friends={social?.friends ?? []}
              onInviteFriend={(fid) => void handleInviteFriendToRoom(fid)}
              onMatchFinished={handleMatchFinished}
              onSaveAccountProfile={updateProfile}
            />
          </Suspense>
        ) : tab === 'public' ? (
          <Suspense
            fallback={
              <div className="max-w-4xl mx-auto py-16 text-center text-xs text-slate-400">
                Räume werden geladen...
              </div>
            }
          >
            <PublicRoomsView
              playerName={nameInput || playerName}
              onJoinRoom={handleJoinFromPublic}
            />
          </Suspense>
        ) : tab === 'practice' ? (
          <Suspense
            fallback={
              <div className="max-w-4xl mx-auto py-16 text-center text-xs text-slate-400">
                Übungsmodus wird geladen...
              </div>
            }
          >
            <PracticeView />
          </Suspense>
        ) : tab === 'pass' ? (
          <Suspense
            fallback={
              <div className="max-w-4xl mx-auto py-16 text-center text-xs text-slate-400">
                Battle Pass wird geladen...
              </div>
            }
          >
            <PassAndWheelView
              account={account}
              initialSubTab={passSubTab}
              onGoToProfile={() => setTab('profile')}
              onSpinWheel={spinWheel}
              onClaimQuest={claimQuest}
              onClaimBattlePassTier={claimBattlePassTier}
              onUpdateProfile={updateProfile}
              onNotify={pushToast}
            />
          </Suspense>
        ) : tab === 'leaderboard' ? (
          <Suspense
            fallback={
              <div className="max-w-4xl mx-auto py-16 text-center text-xs text-slate-400">
                Rekorde werden geladen...
              </div>
            }
          >
            <LeaderboardView playerToken={playerToken} />
          </Suspense>
        ) : tab === 'friends' ? (
          <Suspense
            fallback={
              <div className="max-w-4xl mx-auto py-16 text-center text-xs text-slate-400">
                Freunde werden geladen...
              </div>
            }
          >
            <FriendsView
              account={account}
              social={social}
              onGoToProfile={() => setTab('profile')}
              onSearchUsers={searchUsers}
              onSendFriendRequest={sendFriendRequest}
              onRespondFriendRequest={respondFriendRequest}
              onCancelFriendRequest={cancelFriendRequest}
              onRemoveFriend={removeFriend}
              onChallengeFriend={handleChallengeFriend}
              onInviteFriendToRoom={handleInviteFriendToRoom}
              onRespondInvite={handleRespondInvite}
              onNotify={pushToast}
            />
          </Suspense>
        ) : tab === 'profile' ? (
          <Suspense
            fallback={
              <div className="max-w-4xl mx-auto py-16 text-center text-xs text-slate-400">
                Profil wird geladen...
              </div>
            }
          >
            <AuthAndProfileView
              account={account}
              authLoading={authLoading}
              authError={authError}
              onClearError={clearError}
              onRegister={register}
              onLogin={login}
              onLogout={handleLogout}
              onDeleteAccount={handleDeleteAccount}
              onUpdateProfile={updateProfile}
              onUploadAvatar={uploadAvatarFile}
              onRemoveAvatar={removeAvatar}
              onScratchTicket={scratchTicket}
              onOpenPass={openPass}
              onNotify={pushToast}
            />
          </Suspense>
        ) : tab === 'rules' ? (
          <Suspense
            fallback={
              <div className="max-w-4xl mx-auto py-16 text-center text-xs text-slate-400">
                Regeln werden geladen...
              </div>
            }
          >
            <RulesView />
          </Suspense>
        ) : (
          <div className="max-w-5xl mx-auto w-full flex flex-col gap-7">
            {/* Compact Neon Hero Arena */}
            <motion.section
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="relative rounded-3xl overflow-hidden border border-cyan-500/20 bg-[#0B1022]"
            >
              {!backdropBroken && (
                <img
                  src={backdropImg}
                  alt="Tiefsee"
                  referrerPolicy="no-referrer"
                  onError={() => setBackdropBroken(true)}
                  className="absolute inset-0 w-full h-full object-cover opacity-40 pointer-events-none"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#050814] via-[#050814]/80 to-[#050814]/45 pointer-events-none" />

              <div className="relative z-10 p-6 sm:p-10 flex flex-col gap-7">
                <div className="flex items-center gap-4">
                  <motion.div
                    whileHover={{ rotate: 6, scale: 1.05 }}
                    className="w-16 h-16 rounded-2xl overflow-hidden border border-[#00F5D4]/40 neon-card-cyan bg-[#070B18] shrink-0 flex items-center justify-center"
                  >
                    {!emblemBroken ? (
                      <img
                        src={emblemImg}
                        alt="KrillTiefe"
                        referrerPolicy="no-referrer"
                        onError={() => setEmblemBroken(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Compass className="w-8 h-8 text-[#00F5D4]" />
                    )}
                  </motion.div>

                  <div>
                    <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-50 text-balance">
                      Denk schnell. Schreib selten.
                    </h1>
                    <p className="text-sm text-slate-300 mt-1">
                      Solo oder im Team gegen die Uhr · 2–12 Spieler
                    </p>
                  </div>
                </div>

                {joinCodeInput && (
                  <div className="rounded-2xl bg-[#00F5D4]/10 border border-[#00F5D4]/40 p-3.5 flex items-center justify-between gap-3">
                    <span className="text-sm font-semibold text-cyan-100">
                      Einladung: <strong className="font-mono text-[#00F5D4]">{joinCodeInput}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setInviteHandled(true);
                        joinRoom(joinCodeInput, nameInput.trim() || account?.displayName || 'Spieler');
                      }}
                      className="px-4 py-2 rounded-xl bg-[#00F5D4] text-slate-950 font-extrabold text-xs"
                    >
                      Beitreten
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {/* Create Card */}
                  <form
                    onSubmit={handleCreateRoom}
                    className="bg-[#0B1022]/90 border border-cyan-500/25 rounded-2xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="flex flex-col gap-3.5">
                      <div className="flex items-center justify-between">
                        <h2 className="text-lg font-bold text-slate-50">Raum erstellen</h2>
                        <Plus className="w-4 h-4 text-[#00F5D4]" />
                      </div>

                      <input
                        type="text"
                        maxLength={22}
                        value={nameInput}
                        onChange={(e) => setNameInput(e.target.value)}
                        placeholder="Dein Name..."
                        className="w-full rounded-xl bg-[#070B18] border border-slate-700 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#00F5D4]"
                      />

                      <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#070B18] rounded-xl border border-slate-800">
                        <button
                          type="button"
                          onClick={() => setCreatePrivate(true)}
                          className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
                            createPrivate
                              ? 'bg-[#00F5D4]/20 text-[#00F5D4]'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Privat</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setCreatePrivate(false)}
                          className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
                            !createPrivate
                              ? 'bg-[#00F5D4]/20 text-[#00F5D4]'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          <Users className="w-3.5 h-3.5" />
                          <span>Öffentlich</span>
                        </button>
                      </div>
                    </div>

                    <motion.button
                      whileHover={{ scale: 1.01 }}
                      whileTap={{ scale: 0.98 }}
                      type="submit"
                      disabled={!connected}
                      className="w-full py-3 rounded-xl bg-gradient-to-r from-[#00F5D4] to-cyan-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20"
                    >
                      <span>Lobby starten</span>
                      <ArrowRight className="w-4 h-4" />
                    </motion.button>
                  </form>

                  {/* Join Card */}
                  <form
                    onSubmit={handleJoinRoom}
                    className="bg-[#0B1022]/90 border border-pink-500/25 rounded-2xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="flex flex-col gap-3.5">
                      <div className="flex items-center justify-between">
                        <h2 className="text-lg font-bold text-slate-50">Mit Code beitreten</h2>
                        <Zap className="w-4 h-4 text-[#FF2A85]" />
                      </div>

                      <input
                        type="text"
                        maxLength={8}
                        value={joinCodeInput}
                        onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                        placeholder="Raumcode (z. B. KRL742)"
                        className="w-full rounded-xl bg-[#070B18] border border-slate-700 px-3.5 py-2.5 text-base font-mono tracking-widest uppercase text-[#00F5D4] placeholder:text-slate-500 placeholder:tracking-normal placeholder:normal-case placeholder:font-sans focus:outline-none focus:border-[#FF2A85]"
                      />
                    </div>

                    <motion.button
                      whileHover={{ scale: 1.01 }}
                      whileTap={{ scale: 0.98 }}
                      type="submit"
                      disabled={!connected || !joinCodeInput.trim()}
                      className="w-full py-3 rounded-xl bg-[#FF2A85] hover:bg-pink-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-extrabold text-sm flex items-center justify-center gap-2"
                    >
                      <span>Beitreten</span>
                      <ArrowRight className="w-4 h-4" />
                    </motion.button>
                  </form>
                </div>
              </div>
            </motion.section>

            {/* Compact 3-Icon Quick Mechanics */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-[#0B1022]/80 border border-slate-800/80 rounded-2xl p-4 flex items-center gap-3.5">
                <Zap className="w-5 h-5 text-[#00F5D4] shrink-0" />
                <div>
                  <div className="text-sm font-bold text-slate-100">Abwechselnd</div>
                  <div className="text-xs text-slate-400">5–10s Zeit pro Zug, Enter-Weitertippen</div>
                </div>
              </div>
              <div className="bg-[#0B1022]/80 border border-slate-800/80 rounded-2xl p-4 flex items-center gap-3.5">
                <Heart className="w-5 h-5 text-[#FF2A85] shrink-0" />
                <div>
                  <div className="text-sm font-bold text-slate-100">Solo & Teamrunde</div>
                  <div className="text-xs text-slate-400">Geteilte Leben & 30s Auszeit ab 3 Spielern</div>
                </div>
              </div>
              <div className="bg-[#0B1022]/80 border border-slate-800/80 rounded-2xl p-4 flex items-center gap-3.5">
                <Compass className="w-5 h-5 text-amber-300 shrink-0" />
                <div>
                  <div className="text-sm font-bold text-slate-100">Pass, Quests & Glücksrad</div>
                  <div className="text-xs text-slate-400">XP, Rubbellose, Begleiter & 1v1-Bilanz</div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-slate-400">
              <button
                type="button"
                onClick={() => setTab('practice')}
                className="hover:text-[#00F5D4] transition-colors"
              >
                Übungsmodus
              </button>
              <span className="text-slate-700" aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setTab('leaderboard')}
                className="hover:text-[#00F5D4] transition-colors"
              >
                Rekorde
              </button>
              <span className="text-slate-700" aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setTab('rules')}
                className="hover:text-[#00F5D4] transition-colors"
              >
                Regeln
              </button>
            </div>

            <PWAInstallButton />
          </div>
        )}
      </main>

      <OfflineIndicator />
    </div>
  );
}

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  Camera,
  Check,
  Crown,
  Eye,
  EyeOff,
  Gem,
  Gift,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Shield,
  Sparkles,
  Ticket,
  Trash2,
  User,
  UserPlus,
} from 'lucide-react';
import type { ActionResult, ProfileUpdatePatch } from '../hooks/useAuthAndSocial.ts';
import {
  ACHIEVEMENT_CATALOG,
  ACHIEVEMENT_PEARL_REWARD,
  ACHIEVEMENT_XP_REWARD,
  BANNER_STYLES,
  DEFAULT_LOBBY_AVATAR,
  LOBBY_BASE_AVATAR_IDS,
  MILESTONE_ACHIEVEMENT_IDS,
  REWARD_BY_ID,
  REWARD_CATALOG,
  REWARD_RARITY_LABELS,
  TITLE_LABELS,
  getRewardSourceLabel,
  hasUnlockedAnimation,
  hasUnlockedAvatar,
  hasUnlockedBanner,
  hasUnlockedFrame,
  hasUnlockedPet,
  hasUnlockedTitle,
} from '../shared/progression.ts';
import {
  PLAYER_COLORS,
  UNLOCKABLE_AVATAR_IDS,
  type AccountPublic,
  type AvatarAnimationId,
  type AvatarFrameId,
  type AvatarId,
  type PetId,
  type PlayerTitleId,
  type ProfileBannerId,
  type RewardDefinition,
  type ScratchTicket,
} from '../shared/types.ts';
import { PET_IMAGE_MAP, isSvgRewardArtId } from '../utils/rewardAssets.ts';
import { soundFX } from '../utils/sound.ts';
import { AdminPanel } from './AdminPanel.tsx';
import type { PassSubTab } from './PassAndWheelView.tsx';
import { AVATAR_ICON_MAP, AVATAR_IMAGE_MAP, AVATAR_LABELS, PlayerAvatar } from './PlayerAvatar.tsx';
import { RewardSvgBadge } from './RewardArtwork.tsx';

type ProfileTab = 'profile' | 'tickets' | 'achievements' | 'admin';

interface AuthAndProfileViewProps {
  account: AccountPublic | null;
  authLoading: boolean;
  authError: string | null;
  onClearError: () => void;
  onRegister: (
    username: string,
    password: string,
    displayName?: string
  ) => Promise<ActionResult<AccountPublic>>;
  onLogin: (username: string, password: string) => Promise<ActionResult<AccountPublic>>;
  onLogout: () => Promise<void>;
  onDeleteAccount: (password: string) => Promise<ActionResult<null>>;
  onUpdateProfile: (patch: ProfileUpdatePatch) => Promise<ActionResult<AccountPublic>>;
  onUploadAvatar: (file: File) => Promise<ActionResult<AccountPublic>>;
  onRemoveAvatar: () => Promise<ActionResult<AccountPublic>>;
  onScratchTicket: (
    ticketId: string
  ) => Promise<ActionResult<{ ticket: ScratchTicket; reward: RewardDefinition | null }>>;
  onOpenPass: (subTab?: PassSubTab) => void;
  onNotify: (message: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}

const PET_REWARDS = REWARD_CATALOG.filter((r) => r.kind === 'pet');
const ANIM_REWARDS = REWARD_CATALOG.filter((r) => r.kind === 'animation');
const FRAME_REWARDS = REWARD_CATALOG.filter((r) => r.kind === 'frame');
const TITLE_REWARDS = REWARD_CATALOG.filter((r) => r.kind === 'title');
const BANNER_REWARDS = REWARD_CATALOG.filter((r) => r.kind === 'banner');

function formatScratchedTicketLabel(ticket: ScratchTicket): string {
  if (ticket.dud) return 'Niete';
  if (ticket.rewardId && REWARD_BY_ID[ticket.rewardId]) return REWARD_BY_ID[ticket.rewardId].label;
  if (ticket.bonusStar) return '1 Bonus-Stern + 40 Perlen';
  if ((ticket.pearlsGained ?? 0) > 0) return `+${ticket.pearlsGained} Perlen`;
  if ((ticket.xpGained ?? 0) > 0) return `+${ticket.xpGained} XP`;
  return '1★';
}

function RewardArt({ reward }: { reward: RewardDefinition }) {
  if (reward.kind === 'icon') {
    const id = reward.value as AvatarId;
    const img = AVATAR_IMAGE_MAP[id];
    const Icon = AVATAR_ICON_MAP[id];
    return img ? (
      <img src={img} alt={reward.label} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
    ) : isSvgRewardArtId(id) ? (
      <RewardSvgBadge id={id} className="w-full h-full" />
    ) : (
      (Icon && <Icon className="w-8 h-8 text-[#00F5D4]" />) || <Gift className="w-8 h-8 text-amber-300" />
    );
  }
  if (reward.kind === 'pet') {
    const id = reward.value as PetId;
    const img = PET_IMAGE_MAP[id];
    return img ? (
      <img src={img} alt={reward.label} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
    ) : isSvgRewardArtId(id) ? (
      <RewardSvgBadge id={id} className="w-full h-full" />
    ) : (
      <Gift className="w-8 h-8 text-amber-300" />
    );
  }
  if (reward.kind === 'title') {
    return <Award className="w-8 h-8 text-[#00F5D4]" />;
  }
  if (reward.kind === 'banner') {
    const style = BANNER_STYLES[reward.value as ProfileBannerId];
    return (
      <div
        className="w-full h-full"
        style={style ? { backgroundImage: style.gradient } : undefined}
      />
    );
  }
  return <Sparkles className="w-8 h-8 text-amber-300" />;
}

interface ScratchSurfaceProps {
  ticket: ScratchTicket;
  onReveal: (ticketId: string) => Promise<void>;
  revealing: boolean;
}

const ScratchSurface: React.FC<ScratchSurfaceProps> = ({ ticket, onReveal, revealing }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const triggeredRef = useRef(false);
  const strokeCountRef = useRef(0);

  const paintFoil = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.globalCompositeOperation = 'source-over';
    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, '#475569');
    grad.addColorStop(0.5, '#94A3B8');
    grad.addColorStop(1, '#334155');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    for (let x = -40; x < canvas.width + 40; x += 28) {
      ctx.fillRect(x, 0, 8, canvas.height);
    }

    ctx.fillStyle = '#0F172A';
    ctx.font = '800 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('HIER AUFRUBBELN', canvas.width / 2, canvas.height / 2 - 8);
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillStyle = '#1E293B';
    ctx.fillText(ticket.reason, canvas.width / 2, canvas.height / 2 + 16);
    triggeredRef.current = false;
    strokeCountRef.current = 0;
  }, [ticket.reason]);

  useEffect(() => {
    paintFoil();
  }, [ticket.id, paintFoil]);

  const checkProgress = () => {
    const canvas = canvasRef.current;
    if (!canvas || triggeredRef.current) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let transparent = 0;
    const step = 16; // sample every 4th pixel (RGBA)
    let total = 0;
    for (let i = 3; i < data.length; i += step) {
      total += 1;
      if (data[i] < 40) transparent += 1;
    }
    if (total > 0 && transparent / total >= 0.4) {
      triggeredRef.current = true;
      void onReveal(ticket.id);
    }
  };

  const scratchAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || triggeredRef.current) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * canvas.width;
    const y = ((clientY - rect.top) / rect.height) * canvas.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(x, y, 26, 0, Math.PI * 2);
    ctx.fill();
    strokeCountRef.current += 1;
    if (strokeCountRef.current % 6 === 0) checkProgress();
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative w-full max-w-[360px] h-[196px] rounded-2xl overflow-hidden border border-amber-400/55 bg-gradient-to-br from-[#0F1B33] to-[#1A102B] shadow-[0_20px_50px_-15px_rgba(251,191,36,0.4)] flex flex-col items-center justify-center text-center p-4">
        <Sparkles className="w-8 h-8 text-amber-300 animate-pulse" />
        <p className="font-display text-lg font-extrabold text-amber-200 mt-1">
          {revealing ? 'Wird enthüllt…' : 'Überraschung wartet!'}
        </p>
        <p className="text-xs text-slate-300 mt-0.5">{ticket.reason}</p>
        <canvas
          ref={canvasRef}
          width={360}
          height={196}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drawingRef.current = true;
            scratchAt(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (!drawingRef.current) return;
            scratchAt(e.clientX, e.clientY);
          }}
          onPointerUp={() => {
            drawingRef.current = false;
            checkProgress();
          }}
          onPointerCancel={() => {
            drawingRef.current = false;
          }}
          className="absolute inset-0 w-full h-full touch-none select-none cursor-crosshair"
        />
      </div>
      <button
        type="button"
        disabled={revealing}
        onClick={() => {
          if (triggeredRef.current) return;
          triggeredRef.current = true;
          void onReveal(ticket.id);
        }}
        className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-[#050814] text-xs font-extrabold transition-colors cursor-pointer"
      >
        {revealing ? 'Wird aufgedeckt…' : 'Sofort aufdecken'}
      </button>
    </div>
  );
};

export const AuthAndProfileView: React.FC<AuthAndProfileViewProps> = ({
  account,
  authLoading,
  authError,
  onClearError,
  onRegister,
  onLogin,
  onLogout,
  onDeleteAccount,
  onUpdateProfile,
  onUploadAvatar,
  onRemoveAvatar,
  onScratchTicket,
  onOpenPass,
  onNotify,
}) => {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [tab, setTab] = useState<ProfileTab>('profile');
  const [nameDraft, setNameDraft] = useState(account?.displayName ?? '');
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [revealingTicket, setRevealingTicket] = useState(false);
  const [lastRevealed, setLastRevealed] = useState<{
    ticket: ScratchTicket;
    reward: RewardDefinition | null;
  } | null>(null);
  const [showDeleteBox, setShowDeleteBox] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setNameDraft(account?.displayName ?? '');
    if (!account?.isAdmin && tab === 'admin') {
      setTab('profile');
    }
  }, [account?.displayName, account?.isAdmin, tab]);

  if (authLoading) {
    return (
      <div className="max-w-md mx-auto py-20 flex items-center justify-center gap-2 text-sm text-slate-400">
        <Loader2 className="w-4 h-4 animate-spin text-[#00F5D4]" />
        <span>Sitzung wird geprüft…</span>
      </div>
    );
  }

  // LOGGED-OUT VIEW
  if (!account) {
    const handleAuthSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (authSubmitting) return;
      setAuthSubmitting(true);
      const res =
        authMode === 'login'
          ? await onLogin(username.trim(), password)
          : await onRegister(username.trim(), password, displayName.trim() || undefined);
      setAuthSubmitting(false);
      if (res.ok) {
        setPassword('');
        onNotify(
          authMode === 'login' ? 'Willkommen zurück!' : 'Konto erstellt – du hast 1 Willkommens-Los!',
          'success'
        );
      }
    };

    return (
      <div className="max-w-md mx-auto w-full rounded-3xl bg-[#0B1022]/92 border border-slate-800/90 p-6 sm:p-7 flex flex-col gap-5">
        <div className="text-center">
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-50">
            {authMode === 'login' ? 'Anmelden' : 'Konto erstellen'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Du bleibst auf diesem Gerät automatisch angemeldet.
          </p>
        </div>

        <div className="grid grid-cols-2 rounded-xl bg-[#070B18] border border-slate-800 p-1 gap-1">
          {(
            [
              { id: 'login', label: 'Anmelden', icon: LogIn },
              { id: 'register', label: 'Registrieren', icon: UserPlus },
            ] as const
          ).map((m) => {
            const Icon = m.icon;
            const active = authMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setAuthMode(m.id);
                  onClearError();
                }}
                className={`h-9 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  active ? 'bg-[#00F5D4] text-[#050814]' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {m.label}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleAuthSubmit} className="flex flex-col gap-3.5">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-300">Benutzername</span>
            <input
              type="text"
              required
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="z. B. tiefseetaucher"
              maxLength={24}
              className="h-11 rounded-xl bg-[#070B18] border border-slate-700/90 focus:border-[#00F5D4] px-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
            />
          </label>

          {authMode === 'register' && (
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-300">Anzeigename (optional)</span>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Wie du im Spiel heißt"
                maxLength={24}
                className="h-11 rounded-xl bg-[#070B18] border border-slate-700/90 focus:border-[#00F5D4] px-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
              />
            </label>
          )}

          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-300">Passwort</span>
            <input
              type="password"
              required
              autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={authMode === 'register' ? 'Mindestens 6 Zeichen' : 'Dein Passwort'}
              maxLength={128}
              className="h-11 rounded-xl bg-[#070B18] border border-slate-700/90 focus:border-[#00F5D4] px-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
            />
          </label>

          {authError && (
            <div className="rounded-xl bg-rose-950/50 border border-rose-500/45 px-3.5 py-2 text-xs text-rose-200">
              {authError}
            </div>
          )}

          <button
            type="submit"
            disabled={authSubmitting}
            className="h-11 mt-1 rounded-xl bg-[#00F5D4] hover:bg-[#22ffe0] disabled:opacity-60 text-[#050814] font-display font-extrabold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {authSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{authMode === 'login' ? 'Jetzt anmelden' : 'Konto anlegen'}</span>
          </button>
        </form>
      </div>
    );
  }

  // LOGGED-IN VIEW
  const unscratched = account.scratchTickets.filter((t) => !t.scratched);
  const scratched = [...account.scratchTickets.filter((t) => t.scratched)].sort(
    (a, b) => (b.scratchedAt ?? 0) - (a.scratchedAt ?? 0)
  );
  const activeTicket = unscratched[0] ?? null;
  const xpPct = Math.min(
    100,
    Math.round((account.xpIntoLevel / Math.max(1, account.xpForNextLevel)) * 100)
  );

  const savePatch = async (patch: ProfileUpdatePatch, okMsg?: string) => {
    setSaving(true);
    const res = await onUpdateProfile(patch);
    setSaving(false);
    if (res.ok) {
      if (okMsg) onNotify(okMsg, 'success');
    } else {
      onNotify(res.error || 'Speichern fehlgeschlagen.', 'error');
    }
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingPhoto(true);
    const res = await onUploadAvatar(file);
    setUploadingPhoto(false);
    if (res.ok) {
      onNotify('Profilbild aktualisiert!', 'success');
    } else {
      onNotify(res.error || 'Upload fehlgeschlagen.', 'error');
    }
  };

  const handleRevealTicket = async (ticketId: string) => {
    if (revealingTicket) return;
    setRevealingTicket(true);
    const res = await onScratchTicket(ticketId);
    setRevealingTicket(false);
    if (!res.ok || !res.data) {
      onNotify(res.error || 'Los konnte nicht geöffnet werden.', 'error');
      return;
    }
    setLastRevealed(res.data);
    const { ticket, reward } = res.data;
    if (ticket.dud) {
      soundFX.playRejected();
      onNotify('Leider eine Niete — beim nächsten Mal klappt’s!', 'info');
    } else if (reward) {
      if (reward.rarity === 'legendaer') soundFX.playKrillion();
      else soundFX.playAccepted();
      onNotify(`Freigeschaltet: ${reward.label}!`, 'success');
    } else if (ticket.bonusStar) {
      soundFX.playAccepted();
      onNotify('1 Bonus-Stern + 40 Perlen erhalten!', 'success');
    } else if ((ticket.pearlsGained ?? 0) > 0) {
      soundFX.playAccepted();
      onNotify(`+${ticket.pearlsGained} Perlen erhalten!`, 'success');
    } else if ((ticket.xpGained ?? 0) > 0) {
      soundFX.playAccepted();
      onNotify(`+${ticket.xpGained} XP erhalten!`, 'success');
    } else {
      soundFX.playAccepted();
    }
  };

  const equipReward = async (reward: RewardDefinition) => {
    if (reward.kind === 'icon') {
      await savePatch({ avatar: reward.value as AvatarId, useCustomAvatar: false }, `${reward.label} ausgerüstet!`);
    } else if (reward.kind === 'pet') {
      await savePatch({ equippedPet: reward.value as PetId }, `${reward.label} ausgerüstet!`);
    } else if (reward.kind === 'animation') {
      await savePatch({ avatarAnimation: reward.value as AvatarAnimationId }, `${reward.label} ausgerüstet!`);
    } else if (reward.kind === 'frame') {
      await savePatch({ avatarFrame: reward.value as AvatarFrameId }, `${reward.label} ausgerüstet!`);
    } else if (reward.kind === 'title') {
      await savePatch({ equippedTitle: reward.value as PlayerTitleId }, `${reward.label} ausgerüstet!`);
    } else if (reward.kind === 'banner') {
      await savePatch({ equippedBanner: reward.value as ProfileBannerId }, `${reward.label} ausgerüstet!`);
    }
  };

  const handleDeleteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deletePassword || deleting) return;
    setDeleting(true);
    const res = await onDeleteAccount(deletePassword);
    setDeleting(false);
    if (!res.ok) {
      onNotify(res.error || 'Löschen fehlgeschlagen.', 'error');
    }
  };

  const profileTabs: Array<{ id: ProfileTab; label: string; icon: typeof User; count?: number }> = [
    { id: 'profile', label: 'Profil', icon: User },
    { id: 'tickets', label: 'Rubbellose', icon: Ticket, count: unscratched.length },
    {
      id: 'achievements',
      label: `Auszeichnungen (${account.achievements.length}/${ACHIEVEMENT_CATALOG.length})`,
      icon: Award,
    },
    ...(account.isAdmin ? [{ id: 'admin' as const, label: 'Admin', icon: Shield }] : []),
  ];

  return (
    <div className="max-w-5xl mx-auto w-full flex flex-col gap-5">
      {/* Profile Header */}
      <div
        style={
          account.equippedBanner && BANNER_STYLES[account.equippedBanner]
            ? { backgroundImage: BANNER_STYLES[account.equippedBanner].gradient }
            : undefined
        }
        className="rounded-3xl bg-[#0B1022]/90 border border-slate-800/80 p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-5"
      >
        <div className="flex items-center gap-4 min-w-0">
          <PlayerAvatar
            name={account.displayName}
            color={account.color}
            avatar={account.avatar || DEFAULT_LOBBY_AVATAR}
            customAvatarUrl={account.useCustomAvatar ? account.customAvatarUrl : undefined}
            equippedPet={account.equippedPet}
            avatarAnimation={account.avatarAnimation}
            avatarFrame={account.avatarFrame}
            showPet
            size="lg"
            glow
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-50 truncate">
                {account.displayName}
              </h1>
              {account.isAdmin && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300">
                  <Shield className="w-3.5 h-3.5" />
                  Admin
                </span>
              )}
            </div>
            {account.equippedTitle && TITLE_LABELS[account.equippedTitle] && (
              <p className="text-xs font-semibold text-[#00F5D4] mt-0.5 truncate">
                {TITLE_LABELS[account.equippedTitle]}
              </p>
            )}
            <p className="text-xs text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
              <span>@{account.username}</span>
              <span aria-hidden="true">·</span>
              <span>Level {account.level}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-sky-300 font-mono tabular-nums font-semibold">
                <Gem className="w-3 h-3 text-[#00F5D4]" />
                {account.pearls.toLocaleString('de-DE')} Perlen
              </span>
              {account.bonusStars > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{account.bonusStars}★</span>
                </>
              )}
            </p>
            <div className="flex items-center gap-3 mt-2">
              <div className="w-40 sm:w-56 h-2 rounded-full bg-[#070B18] border border-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#00F5D4] to-sky-400"
                  style={{ width: `${xpPct}%` }}
                />
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-300">
                {account.xpIntoLevel}/{account.xpForNextLevel} XP
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenPass('pass')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-100 cursor-pointer"
          >
            <Crown className="w-3.5 h-3.5 text-amber-300" />
            Battle Pass
          </button>
          <button
            type="button"
            onClick={() => void onLogout()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#070B18] border border-slate-700/80 hover:border-rose-500/50 text-xs font-semibold text-slate-300 hover:text-rose-200 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Abmelden
          </button>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-2xl bg-[#0B1022]/85 border border-slate-800/90 p-1.5 self-start">
        {profileTabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                active
                  ? item.id === 'admin'
                    ? 'bg-amber-400 text-[#050814]'
                    : 'bg-[#00F5D4] text-[#050814]'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
              {typeof item.count === 'number' && item.count > 0 && (
                <span
                  className={`px-1.5 rounded-md text-[10px] font-mono font-extrabold ${
                    active ? 'bg-[#050814]/20 text-[#050814]' : 'bg-amber-400 text-[#050814]'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* PROFILE TAB */}
      {tab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Left: Identity & Stats */}
          <div className="flex flex-col gap-5">
            <section className="rounded-2xl bg-[#0B1022]/90 border border-slate-800/90 p-4 flex flex-col gap-4">
              <h2 className="text-sm font-semibold text-slate-200">
                Einstellungen
              </h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = nameDraft.trim();
                  if (clean) void savePatch({ displayName: clean }, 'Name gespeichert!');
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  maxLength={24}
                  aria-label="Anzeigename"
                  className="flex-1 h-10 rounded-xl bg-[#070B18] border border-slate-700/90 focus:border-[#00F5D4] px-3 text-sm text-slate-100 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={saving || nameDraft.trim() === account.displayName || !nameDraft.trim()}
                  className="px-3.5 h-10 rounded-xl bg-[#00F5D4] disabled:opacity-45 text-[#050814] text-xs font-extrabold cursor-pointer"
                >
                  Speichern
                </button>
              </form>

              {/* Level Visibility Toggle */}
              <button
                type="button"
                onClick={() =>
                  void savePatch(
                    { showLevelInGame: !account.showLevelInGame },
                    account.showLevelInGame
                      ? 'Level wird im Spiel ausgeblendet.'
                      : 'Level wird im Spiel angezeigt.'
                  )
                }
                className="rounded-xl bg-[#070B18] border border-slate-800 hover:border-slate-700 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-slate-200 cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 font-semibold">
                  {account.showLevelInGame ? (
                    <Eye className="w-4 h-4 text-[#00F5D4]" />
                  ) : (
                    <EyeOff className="w-4 h-4 text-slate-500" />
                  )}
                  Level im Spiel anzeigen
                </span>
                <span
                  className={`font-bold ${
                    account.showLevelInGame ? 'text-[#00F5D4]' : 'text-slate-500'
                  }`}
                >
                  {account.showLevelInGame ? 'An' : 'Aus'}
                </span>
              </button>

              {/* Photo upload */}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold text-slate-400">Eigenes Profilbild</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handlePhotoChange}
                  className="hidden"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-100 cursor-pointer"
                  >
                    {uploadingPhoto ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Camera className="w-3.5 h-3.5" />
                    )}
                    {account.hasCustomAvatar ? 'Neues Foto' : 'Foto hochladen'}
                  </button>
                  {account.hasCustomAvatar && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          void savePatch({ useCustomAvatar: !account.useCustomAvatar })
                        }
                        className="px-3 py-2 rounded-xl bg-[#070B18] border border-slate-700 text-xs font-semibold text-[#00F5D4] cursor-pointer"
                      >
                        {account.useCustomAvatar ? 'Icon nutzen' : 'Foto nutzen'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await onRemoveAvatar();
                          if (res.ok) onNotify('Profilbild entfernt.', 'info');
                        }}
                        className="p-2 rounded-xl bg-[#070B18] border border-slate-800 hover:border-rose-500/50 text-slate-400 hover:text-rose-300 cursor-pointer"
                        title="Profilbild löschen"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Color Swatches */}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold text-slate-400">Spielerfarbe</span>
                <div className="flex flex-wrap gap-1.5">
                  {PLAYER_COLORS.map((hex) => {
                    const selected = account.color === hex;
                    return (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Farbe ${hex}`}
                        onClick={() => void savePatch({ color: hex })}
                        className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                          selected
                            ? 'scale-110 ring-2 ring-white ring-offset-1 ring-offset-[#0B1022]'
                            : 'hover:scale-105'
                        }`}
                      >
                        <span className="w-5 h-5 rounded-full" style={{ backgroundColor: hex }} />
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Compact Stats */}
            <section className="rounded-2xl bg-[#0B1022]/90 border border-slate-800/90 p-4 flex flex-col gap-3">
              <h2 className="text-sm font-semibold text-slate-200">
                Statistiken
              </h2>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {[
                  { label: 'Partien', val: account.stats.gamesPlayed },
                  { label: 'Siege', val: account.stats.gamesWon },
                  { label: 'Wörter', val: account.stats.correctWords },
                  { label: 'Krillion', val: account.stats.krillionHits },
                  { label: 'Beste Serie', val: account.stats.bestStreak },
                  {
                    label: 'Rekordtiefe',
                    val: `${account.stats.bestDepthMeters.toLocaleString('de-DE')} m`,
                  },
                ].map((s) => (
                  <div
                    key={s.label}
                    className="rounded-xl bg-[#070B18] border border-slate-800 px-3 py-2"
                  >
                    <span className="text-slate-400 block">{s.label}</span>
                    <span className="font-mono font-extrabold text-sm text-slate-100 tabular-nums">
                      {s.val}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            {/* Delete Account */}
            <section className="rounded-2xl bg-[#0B1022]/80 border border-slate-800/80 p-4">
              {!showDeleteBox ? (
                <button
                  type="button"
                  onClick={() => setShowDeleteBox(true)}
                  className="text-xs text-slate-400 hover:text-rose-300 transition-colors cursor-pointer"
                >
                  Konto dauerhaft löschen…
                </button>
              ) : (
                <form onSubmit={handleDeleteSubmit} className="flex flex-col gap-2.5">
                  <p className="text-xs text-rose-300 font-semibold">
                    Passwort eingeben, um dein Konto unwiderruflich zu löschen:
                  </p>
                  <input
                    type="password"
                    required
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    placeholder="Aktuelles Passwort"
                    className="h-9 rounded-lg bg-[#070B18] border border-rose-500/40 px-3 text-xs text-slate-100 focus:outline-none"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={deleting}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                    >
                      {deleting ? 'Löscht…' : 'Endgültig löschen'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowDeleteBox(false);
                        setDeletePassword('');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs cursor-pointer"
                    >
                      Abbrechen
                    </button>
                  </div>
                </form>
              )}
            </section>
          </div>

          {/* Right: Cosmetics */}
          <div className="lg:col-span-2 flex flex-col gap-5">
            {/* Icons */}
            <section className="rounded-2xl bg-[#0B1022]/90 border border-slate-800/90 p-4 flex flex-col gap-3">
              <h2 className="text-sm font-semibold text-slate-200">
                Spieler-Icons
              </h2>
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                {([...LOBBY_BASE_AVATAR_IDS, ...UNLOCKABLE_AVATAR_IDS] as AvatarId[]).map((id) => {
                  const unlocked = hasUnlockedAvatar(account.unlockedRewards, id);
                  const selected = !account.useCustomAvatar && account.avatar === id;
                  const reward = REWARD_BY_ID[`icon_${id}`];
                  const img = AVATAR_IMAGE_MAP[id];
                  const Icon = AVATAR_ICON_MAP[id];
                  return (
                    <button
                      key={id}
                      type="button"
                      title={
                        unlocked
                          ? AVATAR_LABELS[id]
                          : `${AVATAR_LABELS[id]} (${reward ? getRewardSourceLabel(reward) : 'Gesperrt'})`
                      }
                      onClick={() => {
                        if (!unlocked) {
                          onNotify(
                            `${AVATAR_LABELS[id]}: ${reward ? getRewardSourceLabel(reward) : 'Noch gesperrt'}`,
                            'info'
                          );
                          return;
                        }
                        void savePatch({ avatar: id, useCustomAvatar: false });
                      }}
                      className={`relative h-14 rounded-xl border overflow-hidden flex items-center justify-center transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#00F5D4] ring-2 ring-[#00F5D4]/60 bg-slate-900'
                          : unlocked
                            ? 'border-slate-700/80 bg-[#070B18] hover:border-slate-500 text-slate-200'
                            : 'border-slate-800/70 bg-[#070B18]/60 opacity-45 text-slate-500'
                      }`}
                    >
                      {img ? (
                        <img
                          src={img}
                          alt={AVATAR_LABELS[id]}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : isSvgRewardArtId(id) ? (
                        <RewardSvgBadge id={id} className="w-full h-full" />
                      ) : (
                        Icon && <Icon className="w-5 h-5" />
                      )}
                      {!unlocked && (
                        <span className="absolute inset-0 bg-[#050814]/55 flex items-center justify-center">
                          <Lock className="w-3.5 h-3.5 text-slate-300" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Pets */}
            <section className="rounded-2xl bg-[#0B1022]/90 border border-slate-800/90 p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-200">
                  Haustiere
                </h2>
                {account.equippedPet && (
                  <button
                    type="button"
                    onClick={() => void savePatch({ equippedPet: null })}
                    className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    Ablegen
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {PET_REWARDS.map((r) => {
                  const petId = r.value as PetId;
                  const unlocked = hasUnlockedPet(account.unlockedRewards, petId);
                  const selected = account.equippedPet === petId;
                  const img = PET_IMAGE_MAP[petId];
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        if (!unlocked) {
                          onNotify(`${r.label}: ${getRewardSourceLabel(r)}`, 'info');
                          return;
                        }
                        void savePatch({ equippedPet: selected ? null : petId });
                      }}
                      className={`rounded-xl border p-2 flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#00F5D4] bg-[#00F5D4]/10'
                          : unlocked
                            ? 'border-slate-800 bg-[#070B18] hover:border-slate-600'
                            : 'border-slate-800/70 bg-[#070B18]/60 opacity-50'
                      }`}
                    >
                      <div className="w-10 h-10 rounded-lg overflow-hidden bg-slate-900 shrink-0 relative">
                        {img ? (
                          <img
                            src={img}
                            alt={r.label}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : isSvgRewardArtId(petId) ? (
                          <RewardSvgBadge id={petId} className="w-full h-full" />
                        ) : null}
                        {!unlocked && (
                          <span className="absolute inset-0 bg-[#050814]/55 flex items-center justify-center">
                            <Lock className="w-3 h-3 text-slate-300" />
                          </span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-100 truncate">{r.label}</p>
                        <p className="text-[10px] text-slate-400 truncate">
                          {unlocked ? REWARD_RARITY_LABELS[r.rarity] : getRewardSourceLabel(r)}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Animations & Frames */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {[
                {
                  title: 'Avatar-Animationen',
                  list: ANIM_REWARDS,
                  activeVal: account.avatarAnimation,
                  clear: () => void savePatch({ avatarAnimation: null }),
                  isUnlocked: (v: string) =>
                    hasUnlockedAnimation(account.unlockedRewards, v as AvatarAnimationId),
                  select: (v: string) =>
                    void savePatch({
                      avatarAnimation:
                        account.avatarAnimation === v ? null : (v as AvatarAnimationId),
                    }),
                  isAnim: true,
                },
                {
                  title: 'Avatar-Rahmen',
                  list: FRAME_REWARDS,
                  activeVal: account.avatarFrame,
                  clear: () => void savePatch({ avatarFrame: null }),
                  isUnlocked: (v: string) =>
                    hasUnlockedFrame(account.unlockedRewards, v as AvatarFrameId),
                  select: (v: string) =>
                    void savePatch({
                      avatarFrame: account.avatarFrame === v ? null : (v as AvatarFrameId),
                    }),
                  isAnim: false,
                },
              ].map((group) => (
                <section
                  key={group.title}
                  className="rounded-2xl bg-[#0B1022]/90 border border-slate-800/90 p-4 flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-200">
                      {group.title}
                    </h2>
                    {group.activeVal && (
                      <button
                        type="button"
                        onClick={group.clear}
                        className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        Aus
                      </button>
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {group.list.map((r) => {
                      const unlocked = group.isUnlocked(r.value);
                      const selected = group.activeVal === r.value;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => {
                            if (!unlocked) {
                              onNotify(`${r.label}: ${getRewardSourceLabel(r)}`, 'info');
                              return;
                            }
                            group.select(r.value);
                          }}
                          className={`rounded-xl border px-2.5 py-2 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                            selected
                              ? 'border-[#00F5D4] bg-[#00F5D4]/10'
                              : unlocked
                                ? 'border-slate-800 bg-[#070B18] hover:border-slate-600'
                                : 'border-slate-800/70 bg-[#070B18]/60 opacity-50'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <PlayerAvatar
                              name={account.displayName}
                              color={account.color}
                              avatar={account.avatar || DEFAULT_LOBBY_AVATAR}
                              avatarAnimation={
                                group.isAnim ? (r.value as AvatarAnimationId) : undefined
                              }
                              avatarFrame={!group.isAnim ? (r.value as AvatarFrameId) : undefined}
                              size="xs"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-100 truncate">{r.label}</p>
                              <p className="text-[10px] text-slate-400 truncate">
                                {unlocked ? REWARD_RARITY_LABELS[r.rarity] : getRewardSourceLabel(r)}
                              </p>
                            </div>
                          </div>
                          {selected ? (
                            <Check className="w-3.5 h-3.5 text-[#00F5D4] shrink-0" />
                          ) : !unlocked ? (
                            <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>

            {/* Titles & Profile Banners */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <section className="rounded-2xl bg-[#0B1022]/90 border border-slate-800/90 p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-200">Spieler-Titel</h2>
                  {account.equippedTitle && (
                    <button
                      type="button"
                      onClick={() => void savePatch({ equippedTitle: null })}
                      className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                      Ablegen
                    </button>
                  )}
                </div>
                <div className="flex flex-col gap-1.5 max-h-64 overflow-y-auto pr-0.5">
                  {TITLE_REWARDS.map((r) => {
                    const titleId = r.value as PlayerTitleId;
                    const unlocked = hasUnlockedTitle(account.unlockedRewards, titleId);
                    const selected = account.equippedTitle === titleId;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          if (!unlocked) {
                            onNotify(`${r.label}: ${getRewardSourceLabel(r)}`, 'info');
                            return;
                          }
                          void savePatch({ equippedTitle: selected ? null : titleId });
                        }}
                        className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#00F5D4] bg-[#00F5D4]/10'
                            : unlocked
                              ? 'border-slate-800 bg-[#070B18] hover:border-slate-600'
                              : 'border-slate-800/70 bg-[#070B18]/60 opacity-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-100 truncate">
                            {TITLE_LABELS[titleId] ?? r.label}
                          </p>
                          <p className="text-[10px] text-slate-400 truncate">
                            {unlocked ? REWARD_RARITY_LABELS[r.rarity] : getRewardSourceLabel(r)}
                          </p>
                        </div>
                        {selected ? (
                          <Check className="w-3.5 h-3.5 text-[#00F5D4] shrink-0" />
                        ) : !unlocked ? (
                          <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="rounded-2xl bg-[#0B1022]/90 border border-slate-800/90 p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-200">Profil-Banner</h2>
                  {account.equippedBanner && (
                    <button
                      type="button"
                      onClick={() => void savePatch({ equippedBanner: null })}
                      className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                      Ablegen
                    </button>
                  )}
                </div>
                <div className="flex flex-col gap-1.5 max-h-64 overflow-y-auto pr-0.5">
                  {BANNER_REWARDS.map((r) => {
                    const bannerId = r.value as ProfileBannerId;
                    const unlocked = hasUnlockedBanner(account.unlockedRewards, bannerId);
                    const selected = account.equippedBanner === bannerId;
                    const style = BANNER_STYLES[bannerId];
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          if (!unlocked) {
                            onNotify(`${r.label}: ${getRewardSourceLabel(r)}`, 'info');
                            return;
                          }
                          void savePatch({ equippedBanner: selected ? null : bannerId });
                        }}
                        className={`rounded-xl border px-2.5 py-2 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#00F5D4] bg-[#00F5D4]/10'
                            : unlocked
                              ? 'border-slate-800 bg-[#070B18] hover:border-slate-600'
                              : 'border-slate-800/70 bg-[#070B18]/60 opacity-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-10 h-6 rounded-md border border-slate-700/80 shrink-0"
                            style={style ? { backgroundImage: style.gradient } : undefined}
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-100 truncate">
                              {style?.label ?? r.label}
                            </p>
                            <p className="text-[10px] text-slate-400 truncate">
                              {unlocked ? REWARD_RARITY_LABELS[r.rarity] : getRewardSourceLabel(r)}
                            </p>
                          </div>
                        </div>
                        {selected ? (
                          <Check className="w-3.5 h-3.5 text-[#00F5D4] shrink-0" />
                        ) : !unlocked ? (
                          <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>
          </div>
        </div>
      )}

      {/* SCRATCH TICKETS TAB */}
      {tab === 'tickets' && (
        <div className="flex flex-col gap-5">
          <div className="rounded-3xl bg-[#0B1022]/92 border border-slate-800/90 p-6 sm:p-8 flex flex-col items-center gap-5 text-center">
            {lastRevealed ? (
              <div className="flex flex-col items-center gap-3 max-w-sm">
                <div
                  className={`w-20 h-20 rounded-2xl overflow-hidden bg-[#070B18] border flex items-center justify-center ${
                    lastRevealed.ticket.dud
                      ? 'border-slate-700 text-slate-500'
                      : 'border-amber-400/50'
                  }`}
                >
                  {lastRevealed.ticket.dud ? (
                    <Ticket className="w-8 h-8 text-slate-500" />
                  ) : lastRevealed.reward ? (
                    <RewardArt reward={lastRevealed.reward} />
                  ) : (lastRevealed.ticket.pearlsGained ?? 0) > 0 && !lastRevealed.ticket.bonusStar ? (
                    <Gem className="w-9 h-9 text-[#00F5D4]" />
                  ) : (
                    <Sparkles className="w-9 h-9 text-amber-300" />
                  )}
                </div>
                <span
                  className={`text-xs font-semibold ${
                    lastRevealed.ticket.dud ? 'text-slate-400' : 'text-amber-300'
                  }`}
                >
                  {lastRevealed.ticket.dud
                    ? 'Kein Gewinn'
                    : lastRevealed.reward
                      ? REWARD_RARITY_LABELS[lastRevealed.reward.rarity]
                      : lastRevealed.ticket.bonusStar
                        ? 'Alles gesammelt'
                        : (lastRevealed.ticket.pearlsGained ?? 0) > 0
                          ? 'Perlen-Fund'
                          : 'Erfahrung'}
                </span>
                <h2 className="font-display text-2xl font-extrabold text-slate-50">
                  {lastRevealed.ticket.dud
                    ? 'Leider eine Niete!'
                    : lastRevealed.reward
                      ? lastRevealed.reward.label
                      : lastRevealed.ticket.bonusStar
                        ? '1 Bonus-Stern + 40 Perlen'
                        : (lastRevealed.ticket.pearlsGained ?? 0) > 0
                          ? `+${lastRevealed.ticket.pearlsGained} Perlen`
                          : `+${lastRevealed.ticket.xpGained ?? 0} XP`}
                </h2>
                <p className="text-xs sm:text-sm text-slate-300">
                  {lastRevealed.ticket.dud
                    ? 'Diesmal war leider nichts drin. Versuche dein Glück bei der nächsten Schatzjagd!'
                    : lastRevealed.reward
                      ? lastRevealed.reward.description
                      : lastRevealed.ticket.bonusStar
                        ? 'Du besitzt bereits alle Rubbellos-Preise — dafür gab es Perlen und einen Stern!'
                        : (lastRevealed.ticket.pearlsGained ?? 0) > 0
                          ? 'Die Perlen kannst du in der Schatzjagd gegen Truhen oder neue Lose tauschen.'
                          : 'Die Erfahrung wurde direkt deinem Battle-Pass-Level gutgeschrieben.'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
                  {lastRevealed.reward && (
                    <button
                      type="button"
                      onClick={() => void equipReward(lastRevealed.reward!)}
                      className="px-4 py-2 rounded-xl bg-[#00F5D4] hover:bg-[#22ffe0] text-[#050814] text-xs font-extrabold cursor-pointer"
                    >
                      Sofort ausrüsten
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setLastRevealed(null)}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold cursor-pointer"
                  >
                    {unscratched.length > 0
                      ? `Nächstes Los (${unscratched.length})`
                      : 'Fertig'}
                  </button>
                </div>
              </div>
            ) : activeTicket ? (
              <>
                <div>
                  <h2 className="font-display text-2xl font-extrabold text-slate-50">
                    {unscratched.length}{' '}
                    {unscratched.length === 1 ? 'Rubbellos bereit' : 'Rubbellose bereit'}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-400 mt-1">
                    Rubbel mit Maus oder Finger über die Silberfolie, um deinen Gewinn aufzudecken.
                  </p>
                </div>
                <ScratchSurface
                  ticket={activeTicket}
                  onReveal={handleRevealTicket}
                  revealing={revealingTicket}
                />
              </>
            ) : (
              <div className="py-6 flex flex-col items-center gap-3 max-w-md">
                <Ticket className="w-10 h-10 text-slate-600" />
                <h2 className="font-display text-xl font-extrabold text-slate-100">
                  Keine offenen Rubbellose
                </h2>
                <p className="text-xs sm:text-sm text-slate-400">
                  Verdiene neue Lose durch Auszeichnungen, tägliche & wöchentliche Quests, das
                  Glücksrad oder den Battle Pass.
                </p>
                <div className="flex flex-wrap gap-2 mt-1">
                  <button
                    type="button"
                    onClick={() => onOpenPass('hunt')}
                    className="px-4 py-2 rounded-xl bg-[#00F5D4] text-[#050814] text-xs font-extrabold cursor-pointer"
                  >
                    Zur Schatzjagd
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPass('wheel')}
                    className="px-4 py-2 rounded-xl bg-slate-800 text-slate-100 text-xs font-bold cursor-pointer"
                  >
                    Zum Glücksrad
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPass('quests')}
                    className="px-4 py-2 rounded-xl bg-slate-800 text-slate-100 text-xs font-bold cursor-pointer"
                  >
                    Quests ansehen
                  </button>
                </div>
              </div>
            )}
          </div>

          {scratched.length > 0 && (
            <section className="rounded-2xl bg-[#0B1022]/85 border border-slate-800/80 p-4 flex flex-col gap-2.5">
              <h3 className="text-sm font-semibold text-slate-300">
                Bereits aufgerubbelt ({scratched.length})
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {scratched.slice(0, 18).map((t) => (
                  <div
                    key={t.id}
                    className="rounded-xl bg-[#070B18] border border-slate-800 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <span
                      className={`font-semibold truncate ${
                        t.dud ? 'text-slate-500' : 'text-slate-100'
                      }`}
                    >
                      {formatScratchedTicketLabel(t)}
                    </span>
                    <span className="text-[10px] text-slate-500 truncate">{t.reason}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* ACHIEVEMENTS TAB */}
      {tab === 'achievements' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {ACHIEVEMENT_CATALOG.map((ach) => {
            const unlocked = account.achievements.includes(ach.id);
            const current = Number(account.stats[ach.statKey] ?? 0);
            const pct = unlocked ? 100 : Math.min(100, Math.round((current / ach.target) * 100));
            return (
              <div
                key={ach.id}
                className={`rounded-2xl border p-4 flex flex-col gap-2.5 ${
                  unlocked
                    ? 'bg-[#0B1622] border-emerald-400/45'
                    : 'bg-[#0B1022]/85 border-slate-800/90'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-100">{ach.title}</h3>
                    <p className="text-xs text-slate-400 mt-0.5">{ach.description}</p>
                  </div>
                  {unlocked ? (
                    <Check className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 text-slate-600 shrink-0 mt-0.5" />
                  )}
                </div>
                <div className="flex items-center gap-2.5">
                  <div className="flex-1 h-2 rounded-full bg-[#070B18] overflow-hidden">
                    <div
                      className={`h-full ${unlocked ? 'bg-emerald-400' : 'bg-sky-400'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-slate-300">
                    {Math.min(current, ach.target).toLocaleString('de-DE')}/
                    {ach.target.toLocaleString('de-DE')}
                  </span>
                </div>
                <span className="text-[11px] font-mono text-amber-300/90">
                  +{ACHIEVEMENT_XP_REWARD} XP · +{ACHIEVEMENT_PEARL_REWARD} Perlen
                  {MILESTONE_ACHIEVEMENT_IDS.has(ach.id) ? ' · +1 Los' : ''}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* ADMIN TAB (strictly rendered only for verified admins) */}
      {tab === 'admin' && account.isAdmin && (
        <AdminPanel currentUserId={account.id} onNotify={onNotify} />
      )}
    </div>
  );
};

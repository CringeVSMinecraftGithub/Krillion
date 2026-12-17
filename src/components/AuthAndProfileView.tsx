import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  Camera,
  Check,
  Gift,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Settings,
  Sparkles,
  Star,
  Trash2,
  Trophy,
  UserPlus,
  X,
} from 'lucide-react';
import {
  ACHIEVEMENT_CATALOG,
  ACHIEVEMENT_XP_REWARD,
  REWARD_BY_ID,
  REWARD_CATALOG,
  REWARD_RARITY_LABELS,
  getRewardSourceLabel,
  hasUnlockedAnimation,
  hasUnlockedAvatar,
  hasUnlockedFrame,
  hasUnlockedPet,
} from '../shared/progression.ts';
import {
  BASE_AVATAR_IDS,
  PLAYER_COLORS,
  type AccountPublic,
  type AvatarAnimationId,
  type AvatarFrameId,
  type AvatarId,
  type PetId,
  type RewardDefinition,
  type RewardRarity,
  type ScratchTicket,
} from '../shared/types.ts';
import type { ActionResult, ProfileUpdatePatch } from '../hooks/useAuthAndSocial.ts';
import { PET_IMAGE_MAP, UNLOCKABLE_AVATAR_IMAGE_MAP } from '../utils/rewardAssets.ts';
import { AVATAR_ICON_MAP, AVATAR_IMAGE_MAP, AVATAR_LABELS, PlayerAvatar } from './PlayerAvatar.tsx';
import { ScratchCardModal, type ScratchRevealResult } from './ScratchCardModal.tsx';

interface AuthAndProfileViewProps {
  account: AccountPublic | null;
  authLoading: boolean;
  authError: string | null;
  onClearError: () => void;
  onRegister: (username: string, password: string, displayName?: string) => Promise<ActionResult<AccountPublic>>;
  onLogin: (username: string, password: string) => Promise<ActionResult<AccountPublic>>;
  onLogout: () => Promise<void>;
  onDeleteAccount?: (password: string) => Promise<ActionResult>;
  onUpdateProfile: (patch: ProfileUpdatePatch) => Promise<ActionResult<AccountPublic>>;
  onUploadAvatar: (file: File) => Promise<ActionResult<AccountPublic>>;
  onRemoveAvatar: () => Promise<ActionResult<AccountPublic>>;
  onScratchTicket: (ticketId: string) => Promise<ScratchRevealResult>;
  onOpenPass?: (tab?: 'pass' | 'quests' | 'wheel') => void;
  onNotify: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}

type ProfileSubTab = 'rewards' | 'achievements' | 'account';

const RARITY_COLOR: Record<RewardRarity, string> = {
  selten: 'text-sky-300',
  episch: 'text-violet-300',
  legendaer: 'text-amber-300',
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
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [regAvatarFile, setRegAvatarFile] = useState<File | null>(null);
  const [regAvatarPreviewUrl, setRegAvatarPreviewUrl] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const [subTab, setSubTab] = useState<ProfileSubTab>('rewards');
  const [editDisplayName, setEditDisplayName] = useState(account?.displayName ?? '');
  const [savingName, setSavingName] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [activeTicket, setActiveTicket] = useState<ScratchTicket | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const regFileInputRef = useRef<HTMLInputElement | null>(null);

  const accountId = account?.id;
  const accountDisplayName = account?.displayName;

  useEffect(() => {
    if (accountId && accountDisplayName !== undefined) {
      setEditDisplayName(accountDisplayName);
    }
  }, [accountId, accountDisplayName]);

  useEffect(() => {
    setShowDeleteConfirm(false);
    setDeletePassword('');
    setDeleteError(null);
  }, [accountId]);

  useEffect(() => {
    if (!regAvatarFile) {
      setRegAvatarPreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(regAvatarFile);
    setRegAvatarPreviewUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [regAvatarFile]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    onClearError();
    const cleanUser = username.trim();
    if (cleanUser.length < 3) {
      setLocalError('Benutzername muss mindestens 3 Zeichen lang sein.');
      return;
    }
    if (password.length < 6) {
      setLocalError('Passwort muss mindestens 6 Zeichen lang sein.');
      return;
    }
    if (authMode === 'register') {
      if (password !== passwordConfirm) {
        setLocalError('Die Passwörter stimmen nicht überein.');
        return;
      }
      const pendingAvatar = regAvatarFile;
      const res = await onRegister(cleanUser, password, displayNameInput.trim() || undefined);
      if (res.ok) {
        setPassword('');
        setPasswordConfirm('');
        setRegAvatarFile(null);
        if (pendingAvatar) {
          setUploadingAvatar(true);
          const upRes = await onUploadAvatar(pendingAvatar);
          setUploadingAvatar(false);
          if (!upRes.ok) {
            onNotify(
              upRes.error || 'Konto erstellt, aber das Profilbild konnte nicht hochgeladen werden.',
              'warning'
            );
          }
        }
        onNotify('Konto erstellt – du hast 1 Willkommens-Rubbellos!', 'success');
      }
    } else {
      const res = await onLogin(cleanUser, password);
      if (res.ok) {
        setPassword('');
        onNotify(`Willkommen zurück, ${res.data?.displayName || cleanUser}!`, 'success');
      }
    }
  };

  const handleRegAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
    if (file.type && !allowedTypes.has(file.type)) {
      setLocalError('Bitte wähle ein JPG-, PNG- oder WebP-Bild aus.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setLocalError('Die Bilddatei ist zu groß (max. 10 MB).');
      return;
    }
    setLocalError(null);
    setRegAvatarFile(file);
  };

  const handleDeleteAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onDeleteAccount) return;
    setDeleteError(null);
    if (!deletePassword) {
      setDeleteError('Bitte gib dein Passwort ein.');
      return;
    }
    setDeletingAccount(true);
    const res = await onDeleteAccount(deletePassword);
    setDeletingAccount(false);
    if (res.ok) {
      setDeletePassword('');
      setShowDeleteConfirm(false);
    } else {
      setDeleteError(res.error || 'Konto konnte nicht gelöscht werden.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAvatar(true);
    const res = await onUploadAvatar(file);
    setUploadingAvatar(false);
    if (res.ok) {
      onNotify('Profilbild gespeichert.', 'success');
    } else {
      onNotify(res.error || 'Upload fehlgeschlagen.', 'error');
    }
  };

  const handleRemoveAvatar = async () => {
    setUploadingAvatar(true);
    const res = await onRemoveAvatar();
    setUploadingAvatar(false);
    if (res.ok) {
      onNotify('Profilbild entfernt.', 'info');
    } else {
      onNotify(res.error || 'Entfernen fehlgeschlagen.', 'error');
    }
  };

  const handleSaveDisplayName = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = editDisplayName.trim();
    if (clean.length < 2) {
      onNotify('Anzeigename muss mindestens 2 Zeichen lang sein.', 'warning');
      return;
    }
    setSavingName(true);
    const res = await onUpdateProfile({ displayName: clean });
    setSavingName(false);
    if (res.ok) {
      onNotify('Anzeigename aktualisiert.', 'success');
    } else {
      onNotify(res.error || 'Speichern fehlgeschlagen.', 'error');
    }
  };

  const applyProfilePatch = async (patch: ProfileUpdatePatch, successMsg?: string) => {
    const res = await onUpdateProfile(patch);
    if (res.ok) {
      if (successMsg) onNotify(successMsg, 'success');
      return true;
    }
    onNotify(res.error || 'Änderung fehlgeschlagen.', 'error');
    return false;
  };

  const handleEquipReward = async (reward: RewardDefinition): Promise<boolean> => {
    if (reward.kind === 'pet') {
      return applyProfilePatch({ equippedPet: reward.value as PetId }, `${reward.label} begleitet dich jetzt!`);
    }
    if (reward.kind === 'icon') {
      return applyProfilePatch(
        { avatar: reward.value as AvatarId, useCustomAvatar: false },
        `${reward.label} ausgerüstet!`
      );
    }
    if (reward.kind === 'animation') {
      return applyProfilePatch(
        { avatarAnimation: reward.value as AvatarAnimationId },
        `${reward.label} aktiviert!`
      );
    }
    return applyProfilePatch({ avatarFrame: reward.value as AvatarFrameId }, `${reward.label} aktiviert!`);
  };

  // ==================== SIGNED-OUT VIEW ====================
  if (!account) {
    const visibleError = localError || authError;
    return (
      <div className="max-w-md mx-auto w-full flex flex-col gap-6 py-4">
        <div className="text-center flex flex-col gap-1.5">
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-50">
            {authMode === 'login' ? 'Anmelden' : 'Konto erstellen'}
          </h1>
          <p className="text-sm text-slate-400">
            Speichere Statistiken, füge Freunde hinzu, meistere Quests und rubbel Auszeichnungen frei.
          </p>
        </div>

        <form
          onSubmit={handleAuthSubmit}
          className="bg-[#0B1022] border border-slate-800 rounded-2xl p-6 flex flex-col gap-4"
        >
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#070B18] rounded-xl border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setRegAvatarFile(null);
                setPasswordConfirm('');
                setLocalError(null);
                onClearError();
              }}
              className={`py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                authMode === 'login'
                  ? 'bg-[#00F5D4]/20 text-[#00F5D4]'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Anmelden</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setLocalError(null);
                onClearError();
              }}
              className={`py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                authMode === 'register'
                  ? 'bg-[#00F5D4]/20 text-[#00F5D4]'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Registrieren</span>
            </button>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="auth-username" className="text-xs font-semibold text-slate-300">
              Benutzername
            </label>
            <input
              id="auth-username"
              type="text"
              autoComplete="username"
              maxLength={20}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="z. B. tiefseetaucher"
              className="w-full rounded-xl bg-[#070B18] border border-slate-700 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#00F5D4]"
            />
          </div>

          {authMode === 'register' && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="auth-displayname" className="text-xs font-semibold text-slate-300">
                Anzeigename (optional)
              </label>
              <input
                id="auth-displayname"
                type="text"
                maxLength={22}
                value={displayNameInput}
                onChange={(e) => setDisplayNameInput(e.target.value)}
                placeholder="Name im Spiel"
                className="w-full rounded-xl bg-[#070B18] border border-slate-700 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#00F5D4]"
              />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="auth-password" className="text-xs font-semibold text-slate-300">
              Passwort
            </label>
            <input
              id="auth-password"
              type="password"
              autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mindestens 6 Zeichen"
              className="w-full rounded-xl bg-[#070B18] border border-slate-700 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#00F5D4]"
            />
          </div>

          {authMode === 'register' && (
            <>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="auth-password-confirm" className="text-xs font-semibold text-slate-300">
                  Passwort bestätigen
                </label>
                <input
                  id="auth-password-confirm"
                  type="password"
                  autoComplete="new-password"
                  value={passwordConfirm}
                  onChange={(e) => setPasswordConfirm(e.target.value)}
                  placeholder="Passwort wiederholen"
                  className="w-full rounded-xl bg-[#070B18] border border-slate-700 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#00F5D4]"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-slate-300">
                  Profilbild (optional)
                </span>
                <input
                  ref={regFileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleRegAvatarChange}
                  className="hidden"
                />
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#070B18] border border-slate-700 flex items-center justify-center shrink-0">
                    {regAvatarPreviewUrl ? (
                      <img
                        src={regAvatarPreviewUrl}
                        alt="Vorschau Profilbild"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Camera className="w-5 h-5 text-slate-500" />
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <button
                      type="button"
                      disabled={authLoading}
                      onClick={() => regFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs font-semibold text-slate-100 transition-colors"
                    >
                      <Camera className="w-3.5 h-3.5 text-[#00F5D4]" />
                      <span>{regAvatarFile ? 'Anderes Bild' : 'Bild auswählen'}</span>
                    </button>
                    {regAvatarFile && (
                      <button
                        type="button"
                        disabled={authLoading}
                        onClick={() => setRegAvatarFile(null)}
                        aria-label="Ausgewähltes Bild entfernen"
                        className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-[#070B18] border border-slate-700 hover:border-slate-500 text-xs text-slate-300 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Entfernen</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}

          {visibleError && (
            <p className="text-xs font-semibold text-[#FF2A85]">{visibleError}</p>
          )}

          <button
            type="submit"
            disabled={authLoading}
            className="w-full py-3 rounded-xl bg-[#00F5D4] hover:bg-cyan-300 disabled:opacity-60 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-2 transition-colors mt-1"
          >
            {authLoading && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{authMode === 'login' ? 'Anmelden' : 'Konto anlegen'}</span>
          </button>

          <p className="text-[11px] text-slate-500 text-center leading-relaxed">
            Dein Profilbild, deine Freunde und deine Belohnungen werden dauerhaft gespeichert.
            Beim Registrieren wartet direkt 1 Rubbellos auf dich.
          </p>
        </form>
      </div>
    );
  }

  // ==================== SIGNED-IN PROFILE VIEW ====================
  const unscratchedTickets = account.scratchTickets.filter((t) => !t.scratched);
  const scratchedTickets = account.scratchTickets
    .filter((t) => t.scratched)
    .sort((a, b) => (b.scratchedAt ?? 0) - (a.scratchedAt ?? 0));

  const petRewards = REWARD_CATALOG.filter((r) => r.kind === 'pet');
  const iconRewards = REWARD_CATALOG.filter((r) => r.kind === 'icon');
  const animRewards = REWARD_CATALOG.filter((r) => r.kind === 'animation');
  const frameRewards = REWARD_CATALOG.filter((r) => r.kind === 'frame');

  const statItems = [
    { label: 'Spiele', value: account.stats.gamesPlayed.toLocaleString('de-DE') },
    { label: 'Siege', value: account.stats.gamesWon.toLocaleString('de-DE') },
    { label: 'Wörter', value: account.stats.correctWords.toLocaleString('de-DE') },
    { label: 'Krillion', value: account.stats.krillionHits.toLocaleString('de-DE') },
    { label: 'Beste Tiefe', value: `${account.stats.bestDepthMeters.toLocaleString('de-DE')} m` },
    { label: 'Beste Serie', value: `${account.stats.bestStreak}×` },
  ];

  const activeCustomUrl = account.useCustomAvatar ? account.customAvatarUrl : undefined;
  const heroXpPct =
    account.xpForNextLevel > 0
      ? Math.min(100, Math.round((account.xpIntoLevel / account.xpForNextLevel) * 100))
      : 0;

  return (
    <div className="max-w-5xl mx-auto w-full flex flex-col gap-6">
      {/* Hidden avatar file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Profile Hero */}
      <section className="bg-[#0B1022] border border-slate-800 rounded-2xl p-6 flex flex-col gap-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <PlayerAvatar
              name={account.displayName}
              color={account.color}
              avatar={account.avatar}
              customAvatarUrl={activeCustomUrl}
              equippedPet={account.equippedPet}
              avatarAnimation={account.avatarAnimation}
              avatarFrame={account.avatarFrame}
              showPet
              size="lg"
              glow
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-50 truncate">
                  {account.displayName}
                </h1>
                {account.bonusStars > 0 && (
                  <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums font-bold text-amber-300">
                    <Star className="w-3.5 h-3.5 fill-amber-300" />
                    {account.bonusStars}
                  </span>
                )}
              </div>
              <p className="text-sm text-slate-400 font-mono">@{account.username}</p>
              <div className="mt-2 flex flex-col gap-1 max-w-[240px]">
                <div className="flex items-center justify-between gap-3 text-[11px] font-mono tabular-nums">
                  <span className="font-bold text-[#00F5D4]">Lv. {account.level}</span>
                  <span className="text-slate-400">
                    {account.xpIntoLevel.toLocaleString('de-DE')}/
                    {account.xpForNextLevel.toLocaleString('de-DE')} XP
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-[#00F5D4] transition-all duration-300"
                    style={{ width: `${heroXpPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenPass && (
              <button
                type="button"
                onClick={() => onOpenPass('pass')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#00F5D4] hover:bg-cyan-300 text-slate-950 text-xs font-extrabold transition-colors"
              >
                <Trophy className="w-3.5 h-3.5" />
                <span>Battle Pass & Rad</span>
              </button>
            )}
            <button
              type="button"
              disabled={uploadingAvatar}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs font-bold text-slate-100 transition-colors"
            >
              {uploadingAvatar ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5 text-[#00F5D4]" />
              )}
              <span>{account.hasCustomAvatar ? 'Bild ändern' : 'Bild hochladen'}</span>
            </button>

            {account.hasCustomAvatar && (
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={handleRemoveAvatar}
                aria-label="Profilbild entfernen"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800/80 hover:bg-[#FF2A85]/20 hover:text-rose-200 text-xs font-semibold text-slate-300 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Entfernen</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void onLogout()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#070B18] border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-200 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Abmelden</span>
            </button>
          </div>
        </div>

        {/* Flat Stats Strip */}
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-4 pt-5 border-t border-slate-800/80">
          {statItems.map((s) => (
            <div key={s.label} className="flex flex-col gap-0.5">
              <span className="text-lg sm:text-xl font-extrabold font-mono tabular-nums text-slate-50">
                {s.value}
              </span>
              <span className="text-xs text-slate-400">{s.label}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Sub-navigation */}
      <div className="flex items-center gap-6 border-b border-slate-800 text-sm font-semibold overflow-x-auto">
        <button
          type="button"
          onClick={() => setSubTab('rewards')}
          className={`pb-3 inline-flex items-center gap-2 whitespace-nowrap border-b-2 transition-colors ${
            subTab === 'rewards'
              ? 'border-[#00F5D4] text-[#00F5D4]'
              : 'border-transparent text-slate-400 hover:text-slate-100'
          }`}
        >
          <Gift className="w-4 h-4" />
          <span>Rubbellose & Stil</span>
          {unscratchedTickets.length > 0 && (
            <span className="font-mono tabular-nums text-xs text-amber-300 font-extrabold">
              {unscratchedTickets.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('achievements')}
          className={`pb-3 inline-flex items-center gap-2 whitespace-nowrap border-b-2 transition-colors ${
            subTab === 'achievements'
              ? 'border-[#00F5D4] text-[#00F5D4]'
              : 'border-transparent text-slate-400 hover:text-slate-100'
          }`}
        >
          <Award className="w-4 h-4" />
          <span>Auszeichnungen</span>
          <span className="font-mono tabular-nums text-xs text-slate-500">
            {account.achievements.length}/{ACHIEVEMENT_CATALOG.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('account')}
          className={`pb-3 inline-flex items-center gap-2 whitespace-nowrap border-b-2 transition-colors ${
            subTab === 'account'
              ? 'border-[#00F5D4] text-[#00F5D4]'
              : 'border-transparent text-slate-400 hover:text-slate-100'
          }`}
        >
          <Settings className="w-4 h-4" />
          <span>Konto</span>
        </button>
      </div>

      {/* ==================== TAB: REWARDS & SCRATCH CARDS ==================== */}
      {subTab === 'rewards' && (
        <div className="flex flex-col gap-7">
          {/* Unscratched Tickets */}
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-100">Offene Rubbellose</h2>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {account.unlockedRewards.length}/{REWARD_CATALOG.length} gesammelt
              </span>
            </div>

            {unscratchedTickets.length === 0 ? (
              <p className="text-sm text-slate-400 bg-[#0B1022] border border-slate-800 rounded-2xl p-5">
                Aktuell keine offenen Rubbellose. Du erhältst neue Lose über Auszeichnungen (+
                {ACHIEVEMENT_XP_REWARD} XP & 1 Los), das tägliche Glücksrad, die 3-Tage-Serie,
                Wochenquests, den Battle Pass sowie alle 5 Partien und alle 3 Siege.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {unscratchedTickets.map((ticket) => (
                  <button
                    key={ticket.id}
                    type="button"
                    onClick={() => setActiveTicket(ticket)}
                    className="group text-left rounded-2xl border border-amber-300/40 bg-gradient-to-br from-[#141A33] via-[#0F162C] to-[#1A1628] hover:border-amber-300 p-4 flex items-center justify-between gap-3 transition-all"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-amber-300/15 border border-amber-300/40 flex items-center justify-center shrink-0">
                        <Gift className="w-5 h-5 text-amber-300" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-slate-50">Rubbellos</div>
                        <div className="text-xs text-slate-400 truncate">{ticket.reason}</div>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-amber-300 shrink-0 group-hover:translate-x-0.5 transition-transform">
                      Aufrubbeln
                    </span>
                  </button>
                ))}
              </div>
            )}

            {scratchedTickets.length > 0 && (
              <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-4 gap-y-1 pt-1">
                <span className="text-slate-500 font-semibold">Zuletzt geöffnet:</span>
                {scratchedTickets.slice(0, 5).map((t) => {
                  const rew = t.rewardId ? REWARD_BY_ID[t.rewardId] : undefined;
                  return (
                    <span key={t.id} className="inline-flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-[#00F5D4]" />
                      <span>{rew ? rew.label : t.bonusStar ? '+1 Bonus-Stern' : 'Belohnung'}</span>
                    </span>
                  );
                })}
              </div>
            )}
          </section>

          {/* Wardrobe: Pets */}
          <section className="flex flex-col gap-3">
            <h2 className="text-base font-bold text-slate-100">Haustiere (Begleiter)</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {petRewards.map((item) => {
                const petId = item.value as PetId;
                const unlocked = hasUnlockedPet(account.unlockedRewards, petId);
                const equipped = account.equippedPet === petId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={!unlocked}
                    onClick={() =>
                      void applyProfilePatch({ equippedPet: equipped ? null : petId })
                    }
                    className={`rounded-2xl border p-3.5 flex flex-col items-start gap-2.5 text-left transition-colors ${
                      equipped
                        ? 'bg-[#0C1D2E] border-[#00F5D4]'
                        : unlocked
                          ? 'bg-[#0B1022] border-slate-800 hover:border-slate-600'
                          : 'bg-[#070B18] border-slate-800/70 opacity-60 cursor-not-allowed'
                    }`}
                  >
                    <div className="relative w-full aspect-square rounded-xl overflow-hidden bg-[#050814]">
                      <img
                        src={PET_IMAGE_MAP[petId]}
                        alt={item.label}
                        referrerPolicy="no-referrer"
                        className={`w-full h-full object-cover ${unlocked ? '' : 'grayscale opacity-45'}`}
                      />
                      {!unlocked && (
                        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/40">
                          <Lock className="w-5 h-5 text-slate-300" />
                        </div>
                      )}
                    </div>
                    <div className="w-full min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-sm font-bold text-slate-100 truncate">
                          {item.label}
                        </span>
                        {equipped && <Check className="w-4 h-4 text-[#00F5D4] shrink-0" />}
                      </div>
                      <span className={`text-[11px] font-semibold ${RARITY_COLOR[item.rarity]}`}>
                        {equipped
                          ? 'Aktiv · Klick zum Ablegen'
                          : unlocked
                            ? REWARD_RARITY_LABELS[item.rarity]
                            : getRewardSourceLabel(item)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Wardrobe: Special Icons */}
          <section className="flex flex-col gap-3">
            <h2 className="text-base font-bold text-slate-100">Besondere Spieler-Icons</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {iconRewards.map((item) => {
                const avatarId = item.value as AvatarId;
                const unlocked = hasUnlockedAvatar(account.unlockedRewards, avatarId);
                const equipped = !account.useCustomAvatar && account.avatar === avatarId;
                const imgSrc = UNLOCKABLE_AVATAR_IMAGE_MAP[avatarId];
                const Icon = AVATAR_ICON_MAP[avatarId];
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={!unlocked}
                    onClick={() =>
                      void applyProfilePatch({ avatar: avatarId, useCustomAvatar: false })
                    }
                    className={`rounded-2xl border p-3.5 flex items-center gap-3 text-left transition-colors ${
                      equipped
                        ? 'bg-[#0C1D2E] border-[#00F5D4]'
                        : unlocked
                          ? 'bg-[#0B1022] border-slate-800 hover:border-slate-600'
                          : 'bg-[#070B18] border-slate-800/70 opacity-60 cursor-not-allowed'
                    }`}
                  >
                    <div className="relative w-12 h-12 rounded-xl overflow-hidden bg-[#050814] border border-slate-700 flex items-center justify-center shrink-0">
                      {imgSrc ? (
                        <img
                          src={imgSrc}
                          alt={item.label}
                          referrerPolicy="no-referrer"
                          className={`w-full h-full object-cover ${unlocked ? '' : 'grayscale opacity-45'}`}
                        />
                      ) : (
                        Icon && <Icon className="w-6 h-6 text-amber-300" />
                      )}
                      {!unlocked && (
                        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/50">
                          <Lock className="w-4 h-4 text-slate-300" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-slate-100 truncate">{item.label}</div>
                      <div className={`text-[11px] font-semibold ${RARITY_COLOR[item.rarity]}`}>
                        {equipped
                          ? 'Aktiv'
                          : unlocked
                            ? REWARD_RARITY_LABELS[item.rarity]
                            : getRewardSourceLabel(item)}
                      </div>
                    </div>
                    {equipped && <Check className="w-4 h-4 text-[#00F5D4] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Wardrobe: Animations & Frames */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="flex flex-col gap-3">
              <h2 className="text-base font-bold text-slate-100">Avatar-Animationen</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {animRewards.map((item) => {
                  const animId = item.value as AvatarAnimationId;
                  const unlocked = hasUnlockedAnimation(account.unlockedRewards, animId);
                  const equipped = account.avatarAnimation === animId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() =>
                        void applyProfilePatch({ avatarAnimation: equipped ? null : animId })
                      }
                      className={`rounded-2xl border p-3.5 flex items-center gap-3 text-left transition-colors ${
                        equipped
                          ? 'bg-[#0C1D2E] border-[#00F5D4]'
                          : unlocked
                            ? 'bg-[#0B1022] border-slate-800 hover:border-slate-600'
                            : 'bg-[#070B18] border-slate-800/70 opacity-60 cursor-not-allowed'
                      }`}
                    >
                      <PlayerAvatar
                        name={account.displayName}
                        color={account.color}
                        avatar={account.avatar}
                        avatarAnimation={animId}
                        size="md"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-slate-100 truncate">{item.label}</div>
                        <div className={`text-[11px] font-semibold ${RARITY_COLOR[item.rarity]}`}>
                          {equipped
                            ? 'Aktiv'
                            : unlocked
                              ? REWARD_RARITY_LABELS[item.rarity]
                              : getRewardSourceLabel(item)}
                        </div>
                      </div>
                      {!unlocked ? (
                        <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                      ) : equipped ? (
                        <Check className="w-4 h-4 text-[#00F5D4] shrink-0" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="flex flex-col gap-3">
              <h2 className="text-base font-bold text-slate-100">Profilbild-Rahmen</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {frameRewards.map((item) => {
                  const frameId = item.value as AvatarFrameId;
                  const unlocked = hasUnlockedFrame(account.unlockedRewards, frameId);
                  const equipped = account.avatarFrame === frameId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() =>
                        void applyProfilePatch({ avatarFrame: equipped ? null : frameId })
                      }
                      className={`rounded-2xl border p-3.5 flex items-center gap-3 text-left transition-colors ${
                        equipped
                          ? 'bg-[#0C1D2E] border-[#00F5D4]'
                          : unlocked
                            ? 'bg-[#0B1022] border-slate-800 hover:border-slate-600'
                            : 'bg-[#070B18] border-slate-800/70 opacity-60 cursor-not-allowed'
                      }`}
                    >
                      <PlayerAvatar
                        name={account.displayName}
                        color={account.color}
                        avatar={account.avatar}
                        customAvatarUrl={activeCustomUrl}
                        avatarFrame={frameId}
                        size="md"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-slate-100 truncate">{item.label}</div>
                        <div className={`text-[11px] font-semibold ${RARITY_COLOR[item.rarity]}`}>
                          {equipped
                            ? 'Aktiv'
                            : unlocked
                              ? REWARD_RARITY_LABELS[item.rarity]
                              : getRewardSourceLabel(item)}
                        </div>
                      </div>
                      {!unlocked ? (
                        <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                      ) : equipped ? (
                        <Check className="w-4 h-4 text-[#00F5D4] shrink-0" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ==================== TAB: ACHIEVEMENTS ==================== */}
      {subTab === 'achievements' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {ACHIEVEMENT_CATALOG.map((ach) => {
            const done = account.achievements.includes(ach.id);
            const currentVal = account.stats[ach.statKey] ?? 0;
            const clamped = Math.min(ach.target, currentVal);
            const pct = ach.target > 0 ? Math.round((clamped / ach.target) * 100) : 0;
            return (
              <div
                key={ach.id}
                className={`rounded-2xl border p-4 flex flex-col gap-3 ${
                  done
                    ? 'bg-[#0C1D2E]/80 border-[#00F5D4]/45'
                    : 'bg-[#0B1022] border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-100">{ach.title}</h3>
                    <p className="text-xs text-slate-400 mt-0.5">{ach.description}</p>
                  </div>
                  {done ? (
                    <Check className="w-4 h-4 text-[#00F5D4] shrink-0 mt-0.5" />
                  ) : (
                    <Gift className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" />
                  )}
                </div>

                <div className="flex flex-col gap-1 mt-auto">
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                    <span className={done ? 'text-[#00F5D4] font-bold' : 'text-slate-400'}>
                      {clamped.toLocaleString('de-DE')}/{ach.target.toLocaleString('de-DE')}
                    </span>
                    <span className={done ? 'text-amber-300 font-semibold' : 'text-slate-500'}>
                      {done ? 'Freigeschaltet' : `+${ACHIEVEMENT_XP_REWARD} XP · +1 Los`}
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        done ? 'bg-[#00F5D4]' : 'bg-slate-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ==================== TAB: ACCOUNT SETTINGS ==================== */}
      {subTab === 'account' && (
        <div className="bg-[#0B1022] border border-slate-800 rounded-2xl p-6 flex flex-col gap-6 max-w-2xl">
          <form onSubmit={handleSaveDisplayName} className="flex flex-col gap-2">
            <label htmlFor="profile-display-name" className="text-xs font-semibold text-slate-300">
              Anzeigename im Spiel
            </label>
            <div className="flex gap-2">
              <input
                id="profile-display-name"
                type="text"
                maxLength={22}
                value={editDisplayName}
                onChange={(e) => setEditDisplayName(e.target.value)}
                className="flex-1 min-w-0 rounded-xl bg-[#070B18] border border-slate-700 px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-[#00F5D4]"
              />
              <button
                type="submit"
                disabled={savingName}
                className="px-4 py-2.5 rounded-xl bg-[#00F5D4] hover:bg-cyan-300 disabled:opacity-60 text-slate-950 font-extrabold text-xs whitespace-nowrap"
              >
                {savingName ? 'Speichere...' : 'Speichern'}
              </button>
            </div>
          </form>

          {account.hasCustomAvatar && (
            <div className="flex items-center justify-between gap-4 pt-4 border-t border-slate-800/80">
              <div>
                <div className="text-sm font-bold text-slate-100">Eigenes Profilbild anzeigen</div>
                <div className="text-xs text-slate-400">
                  Wechsle jederzeit zwischen hochgeladenem Foto und Spieler-Icon.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={account.useCustomAvatar}
                onClick={() =>
                  void applyProfilePatch({ useCustomAvatar: !account.useCustomAvatar })
                }
                className={`w-12 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                  account.useCustomAvatar ? 'bg-[#00F5D4]' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-slate-950 transition-transform ${
                    account.useCustomAvatar ? 'translate-x-6' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          )}

          <div className="flex items-center justify-between gap-4 pt-4 border-t border-slate-800/80">
            <div>
              <div className="text-sm font-bold text-slate-100">Level im Spiel anzeigen</div>
              <div className="text-xs text-slate-400">
                Bestimme, ob andere Spieler dein aktuelles Level in Lobbys, Runden und der
                Freundesliste sehen.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={account.showLevelInGame}
              onClick={() =>
                void applyProfilePatch({ showLevelInGame: !account.showLevelInGame })
              }
              className={`w-12 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                account.showLevelInGame ? 'bg-[#00F5D4]' : 'bg-slate-700'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-slate-950 transition-transform ${
                  account.showLevelInGame ? 'translate-x-6' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="flex flex-col gap-2.5 pt-4 border-t border-slate-800/80">
            <span className="text-xs font-semibold text-slate-300">Spielerfarbe</span>
            <div className="flex flex-wrap gap-2">
              {PLAYER_COLORS.map((hex) => {
                const selected = account.color === hex;
                return (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Farbe ${hex}`}
                    aria-pressed={selected}
                    onClick={() => void applyProfilePatch({ color: hex })}
                    className={`w-8 h-8 rounded-full flex items-center justify-center transition-transform ${
                      selected
                        ? 'scale-110 ring-2 ring-slate-100 ring-offset-2 ring-offset-[#0B1022]'
                        : 'hover:scale-105'
                    }`}
                  >
                    <span className="w-6 h-6 rounded-full" style={{ backgroundColor: hex }} />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2.5 pt-4 border-t border-slate-800/80">
            <span className="text-xs font-semibold text-slate-300">Standard-Icons</span>
            <div className="grid grid-cols-6 gap-2">
              {BASE_AVATAR_IDS.map((avatarId) => {
                const imgSrc = AVATAR_IMAGE_MAP[avatarId];
                const Icon = AVATAR_ICON_MAP[avatarId];
                const selected = !account.useCustomAvatar && account.avatar === avatarId;
                return (
                  <button
                    key={avatarId}
                    type="button"
                    title={AVATAR_LABELS[avatarId]}
                    aria-label={AVATAR_LABELS[avatarId]}
                    aria-pressed={selected}
                    onClick={() =>
                      void applyProfilePatch({ avatar: avatarId, useCustomAvatar: false })
                    }
                    className={`h-11 rounded-xl border overflow-hidden flex items-center justify-center transition-colors ${
                      selected
                        ? 'border-[#00F5D4] bg-[#00F5D4]/15 text-[#00F5D4]'
                        : 'border-slate-800 bg-[#070B18] text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {imgSrc ? (
                      <img src={imgSrc} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    ) : (
                      Icon && <Icon className="w-4 h-4" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {onDeleteAccount && (
            <div className="flex flex-col gap-3 pt-5 border-t border-slate-800/80">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-bold text-slate-200">Konto löschen</div>
                  <div className="text-xs text-slate-400">
                    Entfernt dein Profil, dein Profilbild und deine Freundesliste dauerhaft.
                  </div>
                </div>
                {!showDeleteConfirm && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowDeleteConfirm(true);
                      setDeleteError(null);
                      setDeletePassword('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#070B18] border border-slate-700 hover:border-[#FF2A85]/60 hover:text-rose-200 text-xs font-semibold text-slate-300 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Konto löschen</span>
                  </button>
                )}
              </div>

              {showDeleteConfirm && (
                <form
                  onSubmit={handleDeleteAccountSubmit}
                  className="rounded-xl bg-[#070B18] border border-[#FF2A85]/35 p-4 flex flex-col gap-3"
                >
                  <label htmlFor="delete-account-password" className="text-xs font-semibold text-slate-200">
                    Bestätige die Löschung mit deinem aktuellen Passwort
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      id="delete-account-password"
                      type="password"
                      autoComplete="current-password"
                      value={deletePassword}
                      onChange={(e) => setDeletePassword(e.target.value)}
                      placeholder="Aktuelles Passwort"
                      className="flex-1 min-w-0 rounded-xl bg-[#0B1022] border border-slate-700 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#FF2A85]"
                    />
                    <button
                      type="submit"
                      disabled={deletingAccount}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#FF2A85] hover:bg-pink-500 disabled:opacity-60 text-white font-extrabold text-xs whitespace-nowrap transition-colors"
                    >
                      {deletingAccount && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Endgültig löschen</span>
                    </button>
                    <button
                      type="button"
                      disabled={deletingAccount}
                      onClick={() => {
                        setShowDeleteConfirm(false);
                        setDeletePassword('');
                        setDeleteError(null);
                      }}
                      className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold whitespace-nowrap transition-colors"
                    >
                      Abbrechen
                    </button>
                  </div>
                  {deleteError && (
                    <p className="text-xs font-semibold text-[#FF2A85]">{deleteError}</p>
                  )}
                </form>
              )}
            </div>
          )}
        </div>
      )}

      {activeTicket && (
        <ScratchCardModal
          ticket={activeTicket}
          account={account}
          onScratch={onScratchTicket}
          onEquipReward={handleEquipReward}
          onClose={() => setActiveTicket(null)}
        />
      )}
    </div>
  );
};

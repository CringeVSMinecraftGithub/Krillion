import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  Check,
  Clock,
  Crown,
  Flame,
  Gem,
  Gift,
  Lock,
  LogIn,
  Package,
  Shuffle,
  Sparkles,
  Target,
  Ticket,
  Trophy,
} from 'lucide-react';
import type { ActionResult, ProfileUpdatePatch } from '../hooks/useAuthAndSocial.ts';
import {
  BANNER_STYLES,
  BATTLE_PASS_SEASON_NAME,
  BATTLE_PASS_TIERS,
  CHEST_CATALOG,
  REWARD_BY_ID,
  REWARD_RARITY_LABELS,
  SCRATCH_TICKET_PEARL_COST,
  TITLE_LABELS,
  WHEEL_STREAK_BONUS_INTERVAL,
  WHEEL_WEDGES,
  msUntilNextUtcMidnight,
} from '../shared/progression.ts';
import type {
  AccountPublic,
  AvatarAnimationId,
  AvatarFrameId,
  AvatarId,
  ChestOpenResult,
  ChestTierId,
  PetId,
  PlayerTitleId,
  ProfileBannerId,
  RewardDefinition,
  RewardRarity,
  ShellGameResult,
  WheelSpinResult,
} from '../shared/types.ts';
import { PET_IMAGE_MAP, isSvgRewardArtId } from '../utils/rewardAssets.ts';
import { soundFX } from '../utils/sound.ts';
import { AVATAR_ICON_MAP, AVATAR_IMAGE_MAP, PlayerAvatar } from './PlayerAvatar.tsx';
import { RewardSvgBadge } from './RewardArtwork.tsx';

export type PassSubTab = 'pass' | 'quests' | 'wheel' | 'hunt';

interface PassAndWheelViewProps {
  account: AccountPublic | null;
  initialSubTab: PassSubTab;
  onGoToProfile: () => void;
  onSpinWheel: () => Promise<ActionResult<WheelSpinResult>>;
  onPlayShellGame: (pickedIndex: number) => Promise<ActionResult<ShellGameResult>>;
  onOpenChest: (tier: ChestTierId) => Promise<ActionResult<ChestOpenResult>>;
  onBuyScratchTicket: () => Promise<ActionResult<AccountPublic>>;
  onClaimQuest: (
    questId: string
  ) => Promise<ActionResult<{ xpGained: number; ticketsGained: number; pearlsGained: number }>>;
  onClaimBattlePassTier: (
    tier: number
  ) => Promise<ActionResult<{ reward: RewardDefinition | null; ticketsGained: number }>>;
  onUpdateProfile: (patch: ProfileUpdatePatch) => Promise<ActionResult<AccountPublic>>;
  onNotify: (message: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}

function rarityBorder(rarity: RewardRarity): string {
  switch (rarity) {
    case 'legendaer':
      return 'border-amber-400/55 text-amber-300';
    case 'episch':
      return 'border-fuchsia-400/50 text-fuchsia-300';
    default:
      return 'border-cyan-400/40 text-cyan-300';
  }
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeWedgePath(cx: number, cy: number, r: number, startDeg: number, endDeg: number) {
  const start = polarToCartesian(cx, cy, r, startDeg);
  const end = polarToCartesian(cx, cy, r, endDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)} Z`;
}

function RewardThumb({
  reward,
  account,
}: {
  reward: RewardDefinition;
  account: AccountPublic;
}) {
  if (reward.kind === 'icon') {
    const id = reward.value as AvatarId;
    const img = AVATAR_IMAGE_MAP[id];
    const Icon = AVATAR_ICON_MAP[id];
    return (
      <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#070B18] border border-slate-700/80 flex items-center justify-center shrink-0">
        {img ? (
          <img
            src={img}
            alt={reward.label}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        ) : isSvgRewardArtId(id) ? (
          <RewardSvgBadge id={id} className="w-full h-full" />
        ) : (
          Icon && <Icon className="w-6 h-6 text-[#00F5D4]" />
        )}
      </div>
    );
  }
  if (reward.kind === 'pet') {
    const id = reward.value as PetId;
    const img = PET_IMAGE_MAP[id];
    return (
      <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#070B18] border border-slate-700/80 flex items-center justify-center shrink-0">
        {img ? (
          <img
            src={img}
            alt={reward.label}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        ) : isSvgRewardArtId(id) ? (
          <RewardSvgBadge id={id} className="w-full h-full" />
        ) : (
          <Gift className="w-5 h-5 text-amber-300" />
        )}
      </div>
    );
  }
  if (reward.kind === 'animation') {
    return (
      <PlayerAvatar
        name={account.displayName}
        color={account.color}
        avatar={account.avatar}
        avatarAnimation={reward.value as AvatarAnimationId}
        size="md"
      />
    );
  }
  if (reward.kind === 'title') {
    return (
      <div className="w-12 h-12 rounded-xl bg-[#070B18] border border-slate-700/80 flex items-center justify-center text-[#00F5D4] shrink-0">
        <Award className="w-5 h-5" />
      </div>
    );
  }
  if (reward.kind === 'banner') {
    const style = BANNER_STYLES[reward.value as ProfileBannerId];
    return (
      <div
        className="w-12 h-12 rounded-xl border border-slate-700/80 shrink-0"
        style={style ? { backgroundImage: style.gradient } : undefined}
      />
    );
  }
  return (
    <PlayerAvatar
      name={account.displayName}
      color={account.color}
      avatar={account.avatar}
      avatarFrame={reward.value as AvatarFrameId}
      size="md"
    />
  );
}

function ClamSvg({ open, highlight }: { open: boolean; highlight?: boolean }) {
  return (
    <svg viewBox="0 0 96 80" className="w-20 h-16" aria-hidden="true">
      <ellipse cx="48" cy="68" rx="30" ry="7" fill="rgba(2,6,23,0.55)" />
      {open ? (
        <>
          <path
            d="M14 48 C16 20, 32 10, 48 10 C64 10, 80 20, 82 48 Z"
            fill={highlight ? '#164E63' : '#1E293B'}
            stroke={highlight ? '#00F5D4' : '#475569'}
            strokeWidth="2.5"
          />
          <path
            d="M20 46 L48 16 M33 46 L48 14 M63 46 L48 14 M76 46 L48 16"
            stroke="rgba(148,163,184,0.28)"
            strokeWidth="1.5"
          />
          <path
            d="M12 48 C18 66, 78 66, 84 48 Z"
            fill={highlight ? '#0E7490' : '#334155'}
            stroke={highlight ? '#00F5D4' : '#64748B'}
            strokeWidth="2.5"
          />
        </>
      ) : (
        <>
          <path
            d="M14 54 C14 26, 30 16, 48 16 C66 16, 82 26, 82 54 C74 64, 22 64, 14 54 Z"
            fill={highlight ? '#1E3A5F' : '#1E293B'}
            stroke={highlight ? '#00F5D4' : '#64748B'}
            strokeWidth="2.5"
          />
          <path
            d="M24 55 L48 20 M36 57 L48 18 M60 57 L48 18 M72 55 L48 20"
            stroke="rgba(148,163,184,0.3)"
            strokeWidth="1.5"
          />
          <path
            d="M16 52 Q48 60 80 52"
            fill="none"
            stroke="rgba(15,23,42,0.7)"
            strokeWidth="2.5"
          />
        </>
      )}
    </svg>
  );
}

export const PassAndWheelView: React.FC<PassAndWheelViewProps> = ({
  account,
  initialSubTab,
  onGoToProfile,
  onSpinWheel,
  onPlayShellGame,
  onOpenChest,
  onBuyScratchTicket,
  onClaimQuest,
  onClaimBattlePassTier,
  onUpdateProfile,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<PassSubTab>(initialSubTab);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Daily wheel state
  const [rotationDeg, setRotationDeg] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const [spinResult, setSpinResult] = useState<WheelSpinResult | null>(null);
  const [countdownMs, setCountdownMs] = useState(() => msUntilNextUtcMidnight());
  const spinTimerRef = useRef<number | null>(null);

  // Daily shell game state
  const [shellPhase, setShellPhase] = useState<'idle' | 'shuffling' | 'ready' | 'picking' | 'revealed'>('idle');
  const [shellOrder, setShellOrder] = useState<number[]>([0, 1, 2]);
  const [shellResult, setShellResult] = useState<ShellGameResult | null>(null);
  const shuffleTimersRef = useRef<number[]>([]);

  // Chest opening state
  const [openingChest, setOpeningChest] = useState<ChestTierId | null>(null);
  const [chestResult, setChestResult] = useState<ChestOpenResult | null>(null);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    return () => {
      if (spinTimerRef.current !== null) window.clearTimeout(spinTimerRef.current);
      for (const id of shuffleTimersRef.current) window.clearTimeout(id);
    };
  }, []);

  useEffect(() => {
    if (!account || (account.canSpinWheelToday && account.canPlayShellGameToday) || isSpinning) return;
    setCountdownMs(msUntilNextUtcMidnight());
    const id = window.setInterval(() => setCountdownMs(msUntilNextUtcMidnight()), 1000);
    return () => window.clearInterval(id);
  }, [account, isSpinning]);

  if (!account) {
    return (
      <div className="max-w-xl mx-auto w-full rounded-3xl bg-[#0B1022]/92 border border-slate-800/90 p-8 text-center flex flex-col items-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-amber-400/12 border border-amber-400/35 flex items-center justify-center text-amber-300">
          <Trophy className="w-7 h-7" />
        </div>
        <div>
          <h1 className="font-display text-2xl font-extrabold text-slate-50">
            Battle Pass, Quests & Glücksrad
          </h1>
          <p className="text-sm text-slate-400 mt-1.5 max-w-md">
            Melde dich an, um tägliche Quests abzuschließen, im Level aufzusteigen, 20
            Battle-Pass-Stufen abzuholen und täglich am Glücksrad zu drehen.
          </p>
        </div>
        <button
          type="button"
          onClick={onGoToProfile}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#00F5D4] hover:bg-[#22ffe0] text-[#050814] font-display font-extrabold text-sm transition-colors cursor-pointer"
        >
          <LogIn className="w-4 h-4" />
          <span>Zum Profil & Anmelden</span>
        </button>
      </div>
    );
  }

  const claimablePassCount = BATTLE_PASS_TIERS.filter(
    (t) => account.level >= t.tier && !account.claimedBattlePassTiers.includes(t.tier)
  ).length;
  const claimableQuestCount = account.quests.filter(
    (q) => !q.claimed && q.progress >= q.target
  ).length;
  const xpPct = Math.min(
    100,
    Math.round((account.xpIntoLevel / Math.max(1, account.xpForNextLevel)) * 100)
  );

  const handleEquipReward = async (reward: RewardDefinition) => {
    setBusyKey(`eq:${reward.id}`);
    let patch: ProfileUpdatePatch = {};
    if (reward.kind === 'icon') {
      patch = { avatar: reward.value as AvatarId, useCustomAvatar: false };
    } else if (reward.kind === 'pet') {
      patch = { equippedPet: reward.value as PetId };
    } else if (reward.kind === 'animation') {
      patch = { avatarAnimation: reward.value as AvatarAnimationId };
    } else if (reward.kind === 'frame') {
      patch = { avatarFrame: reward.value as AvatarFrameId };
    } else if (reward.kind === 'title') {
      patch = { equippedTitle: reward.value as PlayerTitleId };
    } else if (reward.kind === 'banner') {
      patch = { equippedBanner: reward.value as ProfileBannerId };
    }
    const res = await onUpdateProfile(patch);
    setBusyKey(null);
    if (res.ok) {
      onNotify(`${reward.label} ausgerüstet!`, 'success');
    } else {
      onNotify(res.error || 'Ausrüsten fehlgeschlagen.', 'error');
    }
  };

  const isRewardEquipped = (reward: RewardDefinition): boolean => {
    if (reward.kind === 'icon') return !account.useCustomAvatar && account.avatar === reward.value;
    if (reward.kind === 'pet') return account.equippedPet === reward.value;
    if (reward.kind === 'animation') return account.avatarAnimation === reward.value;
    if (reward.kind === 'frame') return account.avatarFrame === reward.value;
    if (reward.kind === 'title') return account.equippedTitle === reward.value;
    if (reward.kind === 'banner') return account.equippedBanner === reward.value;
    return false;
  };

  const handleClaimTier = async (tier: number) => {
    setBusyKey(`bp:${tier}`);
    const res = await onClaimBattlePassTier(tier);
    setBusyKey(null);
    if (!res.ok || !res.data) {
      onNotify(res.error || 'Abholen fehlgeschlagen.', 'error');
      return;
    }
    soundFX.playKrillion();
    const parts: string[] = [];
    if (res.data.reward) parts.push(res.data.reward.label);
    if (res.data.ticketsGained > 0) {
      parts.push(`${res.data.ticketsGained} Rubbellos${res.data.ticketsGained > 1 ? 'e' : ''}`);
    }
    onNotify(`Stufe ${tier} abgeholt: ${parts.join(' + ')}!`, 'success');
  };

  const handleClaimQuest = async (questId: string, title: string) => {
    setBusyKey(`q:${questId}`);
    const res = await onClaimQuest(questId);
    setBusyKey(null);
    if (!res.ok || !res.data) {
      onNotify(res.error || 'Quest konnte nicht abgeholt werden.', 'error');
      return;
    }
    soundFX.playAccepted();
    const parts = [`+${res.data.xpGained} XP`];
    if (res.data.pearlsGained > 0) parts.push(`+${res.data.pearlsGained} Perlen`);
    if (res.data.ticketsGained > 0) parts.push(`+${res.data.ticketsGained} Los`);
    onNotify(`${title}: ${parts.join(' · ')}!`, 'success');
  };

  const handleSpin = async () => {
    if (isSpinning || !account.canSpinWheelToday) return;
    setIsSpinning(true);
    setSpinResult(null);
    const res = await onSpinWheel();
    if (!res.ok || !res.data) {
      setIsSpinning(false);
      onNotify(res.error || 'Drehen fehlgeschlagen.', 'error');
      return;
    }
    const outcome = res.data;
    const sliceDeg = 360 / WHEEL_WEDGES.length;
    const targetMod = (360 - (outcome.wedgeIndex + 0.5) * sliceDeg) % 360;
    setRotationDeg((prev) => {
      const currentMod = ((prev % 360) + 360) % 360;
      const delta = (targetMod - currentMod + 360) % 360;
      return prev + 360 * 5 + delta;
    });
    soundFX.playJokerUse();

    if (spinTimerRef.current !== null) window.clearTimeout(spinTimerRef.current);
    spinTimerRef.current = window.setTimeout(() => {
      spinTimerRef.current = null;
      setIsSpinning(false);
      setSpinResult(outcome);
      if (outcome.reward) soundFX.playKrillion();
      else soundFX.playAccepted();
      const gained: string[] = [];
      if (outcome.reward) gained.push(outcome.reward.label);
      if (outcome.xpGained > 0) gained.push(`+${outcome.xpGained} XP`);
      if ((outcome.pearlsGained ?? 0) > 0) gained.push(`+${outcome.pearlsGained} Perlen`);
      if (outcome.ticketsGained > 0) {
        gained.push(`${outcome.ticketsGained} Rubbellos${outcome.ticketsGained > 1 ? 'e' : ''}`);
      }
      if (outcome.bonusStarsGained > 0) gained.push(`+${outcome.bonusStarsGained}★`);
      if (outcome.streakBonusTicket) gained.push('inkl. Serien-Bonuslos');
      onNotify(`Glücksrad: ${gained.join(' · ') || outcome.wedge.label}!`, 'success');
    }, 4250);
  };

  const handleStartShuffle = () => {
    if (!account.canPlayShellGameToday || shellPhase === 'shuffling' || shellPhase === 'picking') return;
    for (const id of shuffleTimersRef.current) window.clearTimeout(id);
    shuffleTimersRef.current = [];
    setShellResult(null);
    setShellPhase('shuffling');
    const swaps: Array<[number, number]> = [
      [0, 2],
      [0, 1],
      [1, 2],
      [0, 2],
    ];
    swaps.forEach(([a, b], step) => {
      const id = window.setTimeout(() => {
        setShellOrder((prev) => {
          const next = [...prev];
          [next[a], next[b]] = [next[b], next[a]];
          return next;
        });
      }, step * 250);
      shuffleTimersRef.current.push(id);
    });
    const doneId = window.setTimeout(() => {
      setShellPhase('ready');
    }, swaps.length * 250 + 80);
    shuffleTimersRef.current.push(doneId);
  };

  const handlePickShell = async (slotIndex: number) => {
    if (!account.canPlayShellGameToday || shellPhase === 'shuffling' || shellPhase === 'picking') return;
    setShellPhase('picking');
    const res = await onPlayShellGame(slotIndex);
    if (!res.ok || !res.data) {
      setShellPhase('ready');
      onNotify(res.error || 'Muschel konnte nicht geöffnet werden.', 'error');
      return;
    }
    setShellResult(res.data);
    setShellPhase('revealed');
    if (res.data.picked.kind === 'reward') soundFX.playKrillion();
    else if (res.data.picked.kind === 'dud') soundFX.playRejected();
    else soundFX.playAccepted();
  };

  const handleOpenChest = async (tier: ChestTierId) => {
    if (openingChest || busyKey) return;
    setOpeningChest(tier);
    setChestResult(null);
    const [res] = await Promise.all([
      onOpenChest(tier),
      new Promise((resolve) => window.setTimeout(resolve, 480)),
    ]);
    setOpeningChest(null);
    if (!res.ok || !res.data) {
      onNotify(res.error || 'Truhe konnte nicht geöffnet werden.', 'error');
      return;
    }
    setChestResult(res.data);
    if (res.data.reward?.rarity === 'legendaer') soundFX.playKrillion();
    else soundFX.playAccepted();
  };

  const handleBuyTicket = async () => {
    if (busyKey || openingChest) return;
    setBusyKey('buy_ticket');
    const res = await onBuyScratchTicket();
    setBusyKey(null);
    if (!res.ok) {
      onNotify(res.error || 'Kauf fehlgeschlagen.', 'error');
      return;
    }
    soundFX.playAccepted();
    onNotify('1 Rubbellos gekauft – schau in dein Profil!', 'success');
  };

  const dailyQuests = account.quests.filter((q) => q.frequency === 'daily');
  const weeklyQuests = account.quests.filter((q) => q.frequency === 'weekly');
  const sliceDeg = 360 / WHEEL_WEDGES.length;
  const streakStep = account.wheelStreak % WHEEL_STREAK_BONUS_INTERVAL;

  return (
    <div className="max-w-5xl mx-auto w-full flex flex-col gap-5">
      {/* Season & Level Header */}
      <div className="rounded-3xl bg-[#0B1022]/88 border border-slate-800/80 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-[#00F5D4]">
            Saison 1 · {BATTLE_PASS_SEASON_NAME}
          </span>
          <div className="flex flex-wrap items-baseline gap-4">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-50">
              Level {account.level}
            </h1>
            <span className="inline-flex items-center gap-1.5 text-sm font-mono font-bold tabular-nums text-sky-300">
              <Gem className="w-4 h-4 text-[#00F5D4]" />
              {account.pearls.toLocaleString('de-DE')} Perlen
            </span>
          </div>
          <div className="flex items-center gap-3 mt-1">
            <div className="w-48 sm:w-64 h-2 rounded-full bg-[#070B18] overflow-hidden">
              <div
                className="h-full bg-[#00F5D4] transition-[width] duration-300"
                style={{ width: `${xpPct}%` }}
              />
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-300">
              {account.xpIntoLevel} / {account.xpForNextLevel} XP
            </span>
          </div>
        </div>

        {/* Sub-tab Switcher */}
        <div className="flex flex-wrap rounded-2xl bg-[#070B18] border border-slate-800/80 p-1 gap-1 self-start lg:self-auto">
          {(
            [
              { id: 'pass', label: 'Battle Pass', icon: Crown, badge: claimablePassCount },
              { id: 'quests', label: 'Quests', icon: Target, badge: claimableQuestCount },
              {
                id: 'wheel',
                label: 'Glücksrad',
                icon: Sparkles,
                badge: account.canSpinWheelToday ? 1 : 0,
              },
              {
                id: 'hunt',
                label: 'Schatzjagd',
                icon: Gem,
                badge: account.canPlayShellGameToday ? 1 : 0,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#00F5D4] text-[#050814]'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
                {item.badge > 0 && (
                  <span
                    className={`ml-0.5 text-[11px] font-mono tabular-nums font-extrabold ${
                      active ? 'text-[#050814]/80' : 'text-amber-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* BATTLE PASS TAB */}
      {subTab === 'pass' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {BATTLE_PASS_TIERS.map((tier) => {
            const reward = tier.rewardId ? REWARD_BY_ID[tier.rewardId] : undefined;
            const reached = account.level >= tier.tier;
            const claimed = account.claimedBattlePassTiers.includes(tier.tier);
            const owned = reward ? account.unlockedRewards.includes(reward.id) : false;
            const equipped = reward ? isRewardEquipped(reward) : false;

            return (
              <div
                key={tier.tier}
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 bg-[#0B1022]/90 ${
                  reached && !claimed
                    ? 'border-[#00F5D4]/70 neon-card-cyan'
                    : tier.highlight
                      ? 'border-amber-400/40'
                      : 'border-slate-800/90'
                }`}
              >
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-extrabold text-slate-300">
                      Stufe {tier.tier}
                    </span>
                    {reward ? (
                      <span className={`font-semibold text-[11px] ${rarityBorder(reward.rarity).split(' ')[1]}`}>
                        {REWARD_RARITY_LABELS[reward.rarity]}
                      </span>
                    ) : (
                      <span className="font-semibold text-[11px] text-amber-300">Rubbellose</span>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    {reward ? (
                      <RewardThumb reward={reward} account={account} />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-amber-400/12 border border-amber-400/35 flex items-center justify-center text-amber-300 shrink-0">
                        <Ticket className="w-6 h-6" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-slate-100 leading-tight truncate">
                        {tier.label}
                      </p>
                      <p className="text-[11px] text-slate-400 line-clamp-2 mt-0.5">
                        {reward ? reward.description : `${tier.tickets} neue Rubbellose im Profil.`}
                      </p>
                    </div>
                  </div>
                </div>

                {claimed ? (
                  reward && owned ? (
                    <button
                      type="button"
                      disabled={equipped || busyKey === `eq:${reward.id}`}
                      onClick={() => void handleEquipReward(reward)}
                      className={`h-9 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                        equipped
                          ? 'bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 cursor-default'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-100 cursor-pointer'
                      }`}
                    >
                      {equipped ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Ausgerüstet
                        </>
                      ) : (
                        'Ausrüsten'
                      )}
                    </button>
                  ) : (
                    <div className="h-9 rounded-xl bg-emerald-500/10 border border-emerald-400/25 text-emerald-300 text-xs font-semibold inline-flex items-center justify-center gap-1">
                      <Check className="w-3.5 h-3.5" />
                      Abgeholt
                    </div>
                  )
                ) : reached ? (
                  <button
                    type="button"
                    disabled={busyKey === `bp:${tier.tier}`}
                    onClick={() => void handleClaimTier(tier.tier)}
                    className="h-9 rounded-xl bg-[#00F5D4] hover:bg-[#22ffe0] text-[#050814] text-xs font-extrabold transition-colors cursor-pointer"
                  >
                    {busyKey === `bp:${tier.tier}` ? 'Wird abgeholt…' : 'Abholen'}
                  </button>
                ) : (
                  <div className="h-9 rounded-xl bg-[#070B18] border border-slate-800 text-slate-500 text-xs font-semibold inline-flex items-center justify-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" />
                    Ab Level {tier.tier}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* QUESTS TAB */}
      {subTab === 'quests' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[
            { title: 'Tägliche Quests', subtitle: 'Erneuern sich um 00:00 UTC', list: dailyQuests },
            { title: 'Wöchentliche Quests', subtitle: 'Erneuern sich montags (UTC)', list: weeklyQuests },
          ].map((group) => (
            <section
              key={group.title}
              className="rounded-2xl bg-[#0B1022]/90 border border-slate-800/90 p-5 flex flex-col gap-3.5"
            >
              <div>
                <h2 className="font-display text-lg font-extrabold text-slate-50">{group.title}</h2>
                <p className="text-xs text-slate-400">{group.subtitle}</p>
              </div>
              <div className="flex flex-col gap-3">
                {group.list.map((q) => {
                  const pct = Math.min(100, Math.round((q.progress / Math.max(1, q.target)) * 100));
                  const done = q.progress >= q.target;
                  return (
                    <div
                      key={q.id}
                      className={`rounded-xl bg-[#070B18] border p-3.5 flex flex-col gap-2.5 ${
                        done && !q.claimed ? 'border-[#00F5D4]/60' : 'border-slate-800'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-slate-100">{q.title}</p>
                          <p className="text-xs text-slate-400">{q.description}</p>
                        </div>
                        <span className="text-xs font-mono font-semibold text-amber-300 shrink-0 text-right">
                          +{q.xpReward} XP · +{q.frequency === 'daily' ? 10 : 20} Perlen
                          {q.ticketReward > 0 ? ` · +${q.ticketReward} Los` : ''}
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="flex-1 h-2 rounded-full bg-slate-900 overflow-hidden">
                          <div
                            className={`h-full transition-[width] duration-300 ${
                              done ? 'bg-[#00F5D4]' : 'bg-sky-400'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-xs font-mono tabular-nums text-slate-300">
                          {Math.min(q.progress, q.target)}/{q.target}
                        </span>
                        {q.claimed ? (
                          <span className="text-xs font-semibold text-emerald-300 inline-flex items-center gap-1">
                            <Check className="w-3.5 h-3.5" />
                            Fertig
                          </span>
                        ) : done ? (
                          <button
                            type="button"
                            disabled={busyKey === `q:${q.id}`}
                            onClick={() => void handleClaimQuest(q.id, q.title)}
                            className="px-3 py-1 rounded-lg bg-[#00F5D4] hover:bg-[#22ffe0] text-[#050814] text-xs font-extrabold cursor-pointer"
                          >
                            Abholen
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* DAILY WHEEL TAB */}
      {subTab === 'wheel' && (
        <div className="rounded-3xl bg-[#0B1022]/92 border border-slate-800/90 p-6 sm:p-8 flex flex-col lg:flex-row items-center justify-center gap-8">
          {/* Animated SVG Wheel */}
          <div className="relative w-72 h-72 sm:w-80 sm:h-80 shrink-0 flex items-center justify-center">
            {/* Top Pointer */}
            <div
              aria-hidden="true"
              className="absolute -top-2 left-1/2 -translate-x-1/2 z-20 w-0 h-0 border-l-[12px] border-r-[12px] border-t-[22px] border-l-transparent border-r-transparent border-t-[#00F5D4] drop-shadow-[0_4px_10px_rgba(0,245,212,0.75)]"
            />
            <div
              className="w-full h-full rounded-full shadow-[0_0_50px_-10px_rgba(0,245,212,0.35)]"
              style={{
                transform: `rotate(${rotationDeg}deg)`,
                transition: isSpinning
                  ? 'transform 4.2s cubic-bezier(0.15, 0.85, 0.2, 1)'
                  : 'none',
                willChange: 'transform',
              }}
            >
              <svg viewBox="0 0 320 320" className="w-full h-full">
                <circle cx="160" cy="160" r="156" fill="#070B18" stroke="#1E293B" strokeWidth="6" />
                {WHEEL_WEDGES.map((wedge, i) => {
                  const startDeg = i * sliceDeg - 90;
                  const endDeg = (i + 1) * sliceDeg - 90;
                  const midDeg = startDeg + sliceDeg / 2;
                  const labelPos = polarToCartesian(160, 160, 102, midDeg);
                  return (
                    <g key={wedge.id}>
                      <path
                        d={describeWedgePath(160, 160, 148, startDeg, endDeg)}
                        fill={wedge.color}
                        stroke="#050814"
                        strokeWidth="2.5"
                      />
                      <text
                        x={labelPos.x}
                        y={labelPos.y}
                        fill={wedge.accent}
                        fontSize="12.5"
                        fontWeight="800"
                        textAnchor="middle"
                        dominantBaseline="middle"
                        transform={`rotate(${midDeg + 90} ${labelPos.x} ${labelPos.y})`}
                      >
                        {wedge.shortLabel}
                      </text>
                    </g>
                  );
                })}
                <circle cx="160" cy="160" r="24" fill="#0B1022" stroke="#00F5D4" strokeWidth="3" />
                <circle cx="160" cy="160" r="6" fill="#00F5D4" />
              </svg>
            </div>
          </div>

          {/* Controls & Info */}
          <div className="flex flex-col gap-4 max-w-sm w-full text-center lg:text-left">
            <div>
              <h2 className="font-display text-2xl font-extrabold text-slate-50">
                Tägliches Glücksrad
              </h2>
              <p className="text-sm text-slate-400 mt-1">
                Drehe einmal pro Tag für XP, Rubbellose oder exklusive Spezial-Belohnungen.
              </p>
            </div>

            <div className="rounded-xl bg-[#070B18] border border-slate-800 px-4 py-3 flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
                <Flame className="w-4 h-4" />
                Dreh-Serie: {account.wheelStreak} {account.wheelStreak === 1 ? 'Tag' : 'Tage'}
              </span>
              <span className="text-slate-400">
                {streakStep === 0 && account.wheelStreak > 0
                  ? 'Bonus erreicht!'
                  : `Noch ${WHEEL_STREAK_BONUS_INTERVAL - streakStep} bis Bonuslos`}
              </span>
            </div>

            {account.canSpinWheelToday || isSpinning ? (
              <button
                type="button"
                disabled={isSpinning}
                onClick={() => void handleSpin()}
                className="h-12 rounded-2xl bg-[#00F5D4] hover:bg-[#22ffe0] disabled:opacity-60 text-[#050814] font-display font-extrabold text-base transition-colors cursor-pointer"
              >
                {isSpinning ? 'Rad dreht sich…' : 'Jetzt kostenlos drehen'}
              </button>
            ) : (
              <div className="h-12 rounded-2xl bg-[#070B18] border border-slate-800 px-4 flex items-center justify-center gap-2 text-sm font-mono tabular-nums text-slate-300">
                <Clock className="w-4 h-4 text-[#00F5D4]" />
                <span>Nächster Dreh in {formatCountdown(countdownMs)}</span>
              </div>
            )}

            {spinResult && !isSpinning && (
              <div className="rounded-2xl bg-emerald-950/35 border border-emerald-400/40 p-4 flex flex-col gap-1">
                <span className="text-xs font-semibold text-emerald-300">
                  Gewonnen
                </span>
                <p className="font-display text-lg font-extrabold text-slate-50">
                  {spinResult.reward ? spinResult.reward.label : spinResult.wedge.label}
                </p>
                <p className="text-xs text-slate-300">
                  {[
                    spinResult.xpGained > 0 ? `+${spinResult.xpGained} XP` : null,
                    (spinResult.pearlsGained ?? 0) > 0 ? `+${spinResult.pearlsGained} Perlen` : null,
                    spinResult.ticketsGained > 0
                      ? `+${spinResult.ticketsGained} Rubbellos${spinResult.ticketsGained > 1 ? 'e' : ''}`
                      : null,
                    spinResult.bonusStarsGained > 0 ? `+${spinResult.bonusStarsGained} Bonussterne` : null,
                    spinResult.streakBonusTicket ? 'inkl. Serien-Bonuslos!' : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TREASURE HUNT TAB */}
      {subTab === 'hunt' && (
        <div className="flex flex-col gap-5">
          {/* Daily Shell Game */}
          <section className="rounded-3xl bg-[#0B1022]/88 border border-slate-800/80 p-6 flex flex-col items-center gap-5 text-center">
            <div className="max-w-md">
              <h2 className="font-display text-2xl font-extrabold text-slate-50">
                Tägliches Muschel-Tauchen
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">
                Mische die drei Muscheln und öffne eine für Perlen, ein Rubbellos oder ein seltenes
                Sammelstück.
              </p>
            </div>

            {account.canPlayShellGameToday || shellResult ? (
              <>
                <div className="relative w-full max-w-md h-32">
                  {[0, 1, 2].map((clamId) => {
                    const slotIdx = shellResult ? clamId : shellOrder.indexOf(clamId);
                    const outcome = shellResult ? shellResult.shells[clamId] : undefined;
                    const isPicked = shellResult ? shellResult.pickedIndex === clamId : false;
                    const canClick =
                      !shellResult &&
                      account.canPlayShellGameToday &&
                      (shellPhase === 'ready' || shellPhase === 'idle');
                    return (
                      <button
                        key={clamId}
                        type="button"
                        disabled={!canClick}
                        onClick={() => void handlePickShell(slotIdx)}
                        aria-label={`Muschel ${slotIdx + 1}`}
                        style={{
                          transform: `translateX(${slotIdx * 100}%)`,
                        }}
                        className={`absolute top-0 left-0 w-1/3 h-full flex flex-col items-center justify-center gap-1.5 transition-transform duration-200 ease-out ${
                          canClick ? 'cursor-pointer hover:-translate-y-1' : 'cursor-default'
                        }`}
                      >
                        <ClamSvg open={Boolean(shellResult)} highlight={isPicked} />
                        {outcome ? (
                          <span
                            className={`text-xs font-semibold leading-tight px-1 ${
                              outcome.kind === 'dud'
                                ? 'text-slate-500'
                                : isPicked
                                  ? 'text-[#00F5D4]'
                                  : 'text-slate-300'
                            }`}
                          >
                            {outcome.label}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-500">Muschel {slotIdx + 1}</span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {!shellResult ? (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      disabled={shellPhase === 'shuffling' || shellPhase === 'picking'}
                      onClick={handleStartShuffle}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-100 text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      {shellPhase === 'shuffling' ? 'Mischt…' : 'Mischen'}
                    </button>
                    <span className="text-xs text-slate-400">
                      {shellPhase === 'picking'
                        ? 'Öffnet…'
                        : shellPhase === 'shuffling'
                          ? 'Gut aufpassen…'
                          : 'Klicke eine Muschel an'}
                    </span>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-[#070B18] border border-slate-800 px-5 py-3.5 flex flex-col items-center gap-2 max-w-sm w-full">
                    <p
                      className={`text-sm font-bold ${
                        shellResult.picked.kind === 'dud' ? 'text-slate-300' : 'text-[#00F5D4]'
                      }`}
                    >
                      {shellResult.picked.kind === 'dud'
                        ? 'Leider leer — morgen wieder!'
                        : `Gefunden: ${shellResult.picked.label}`}
                    </p>
                    {shellResult.reward && (
                      <button
                        type="button"
                        onClick={() => void handleEquipReward(shellResult.reward!)}
                        className="px-3.5 py-1.5 rounded-xl bg-[#00F5D4] hover:bg-cyan-300 text-[#050814] text-xs font-bold cursor-pointer"
                      >
                        Sofort ausrüsten
                      </button>
                    )}
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      Morgen wieder verfügbar ({formatCountdown(countdownMs)})
                    </span>
                  </div>
                )}
              </>
            ) : (
              <div className="h-11 rounded-2xl bg-[#070B18] border border-slate-800 px-4 inline-flex items-center gap-2 text-xs sm:text-sm font-mono tabular-nums text-slate-300">
                <Clock className="w-4 h-4 text-[#00F5D4]" />
                <span>Morgen wieder verfügbar ({formatCountdown(countdownMs)})</span>
              </div>
            )}
          </section>

          {/* Chests & Ticket Exchange */}
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-100">Schatztruhen & Los-Tausch</h2>
              <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold tabular-nums text-sky-300">
                <Gem className="w-3.5 h-3.5 text-[#00F5D4]" />
                {account.pearls.toLocaleString('de-DE')} Perlen
              </span>
            </div>

            {chestResult && (
              <div className="rounded-2xl bg-[#0B1426] border border-[#00F5D4]/40 p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  {chestResult.reward ? (
                    <RewardThumb reward={chestResult.reward} account={account} />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-[#070B18] border border-slate-800 flex items-center justify-center text-[#00F5D4] shrink-0">
                      <Package className="w-6 h-6" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs text-[#00F5D4] font-medium">
                      {CHEST_CATALOG[chestResult.tier].label}
                      {chestResult.reward
                        ? ` · ${REWARD_RARITY_LABELS[chestResult.reward.rarity]}`
                        : ''}
                    </p>
                    <p className="text-base font-extrabold text-slate-50 truncate">
                      {chestResult.label}
                    </p>
                    {chestResult.reward?.kind === 'title' && (
                      <p className="text-xs text-slate-400">
                        Titel: {TITLE_LABELS[chestResult.reward.value as PlayerTitleId]}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {chestResult.reward && (
                    <button
                      type="button"
                      disabled={isRewardEquipped(chestResult.reward)}
                      onClick={() => void handleEquipReward(chestResult.reward!)}
                      className="px-3.5 py-2 rounded-xl bg-[#00F5D4] hover:bg-cyan-300 disabled:opacity-50 text-[#050814] text-xs font-bold cursor-pointer"
                    >
                      {isRewardEquipped(chestResult.reward) ? 'Ausgerüstet' : 'Ausrüsten'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setChestResult(null)}
                    className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    Okay
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(['coral', 'abyss'] as const).map((tier) => {
                const chest = CHEST_CATALOG[tier];
                const canAfford = account.pearls >= chest.cost;
                const isOpening = openingChest === tier;
                return (
                  <div
                    key={tier}
                    className={`rounded-2xl bg-[#0B1022]/88 border p-5 flex flex-col justify-between gap-4 ${
                      tier === 'abyss' ? 'border-amber-400/35' : 'border-slate-800/80'
                    }`}
                  >
                    <div className="flex flex-col gap-2">
                      <div
                        className={`w-11 h-11 rounded-xl flex items-center justify-center ${
                          tier === 'abyss'
                            ? 'bg-amber-400/12 text-amber-300'
                            : 'bg-[#00F5D4]/12 text-[#00F5D4]'
                        } ${isOpening ? 'animate-chest-wobble' : ''}`}
                      >
                        <Package className="w-5 h-5" />
                      </div>
                      <h3 className="text-base font-bold text-slate-100">{chest.label}</h3>
                      <p className="text-xs text-slate-400">{chest.description}</p>
                      <p className="text-[11px] text-slate-500">{chest.oddsHint}</p>
                    </div>
                    <button
                      type="button"
                      disabled={!canAfford || Boolean(openingChest) || Boolean(busyKey)}
                      onClick={() => void handleOpenChest(tier)}
                      className={`h-10 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 ${
                        tier === 'abyss'
                          ? 'bg-amber-400 hover:bg-amber-300 text-[#050814]'
                          : 'bg-[#00F5D4] hover:bg-cyan-300 text-[#050814]'
                      }`}
                    >
                      <Gem className="w-3.5 h-3.5" />
                      <span>{isOpening ? 'Öffnet…' : `${chest.cost} Perlen`}</span>
                    </button>
                  </div>
                );
              })}

              <div className="rounded-2xl bg-[#0B1022]/88 border border-slate-800/80 p-5 flex flex-col justify-between gap-4">
                <div className="flex flex-col gap-2">
                  <div className="w-11 h-11 rounded-xl bg-slate-800 text-amber-300 flex items-center justify-center">
                    <Ticket className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-bold text-slate-100">Rubbellos kaufen</h3>
                  <p className="text-xs text-slate-400">
                    Tausche Perlen direkt gegen ein neues Rubbellos in deinem Profil.
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Kann Nieten, Perlen, XP oder Sammelstücke enthalten.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={
                    account.pearls < SCRATCH_TICKET_PEARL_COST ||
                    busyKey === 'buy_ticket' ||
                    Boolean(openingChest)
                  }
                  onClick={() => void handleBuyTicket()}
                  className="h-10 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-45 text-slate-100 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Gem className="w-3.5 h-3.5 text-[#00F5D4]" />
                  <span>
                    {busyKey === 'buy_ticket'
                      ? 'Wird gekauft…'
                      : `${SCRATCH_TICKET_PEARL_COST} Perlen`}
                  </span>
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};

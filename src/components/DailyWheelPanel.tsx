import React, { useEffect, useRef, useState } from 'react';
import { Check, Clock, Flame, Gift, Loader2, Sparkles, Star } from 'lucide-react';
import type { ActionResult, ProfileUpdatePatch } from '../hooks/useAuthAndSocial.ts';
import {
  REWARD_RARITY_LABELS,
  WHEEL_EXCLUSIVE_REWARDS,
  WHEEL_STREAK_BONUS_INTERVAL,
  WHEEL_WEDGES,
  msUntilNextUtcMidnight,
} from '../shared/progression.ts';
import type {
  AccountPublic,
  AvatarAnimationId,
  AvatarFrameId,
  AvatarId,
  PetId,
  RewardDefinition,
  WheelSpinResult,
} from '../shared/types.ts';
import { PET_IMAGE_MAP, UNLOCKABLE_AVATAR_IMAGE_MAP } from '../utils/rewardAssets.ts';
import { soundFX } from '../utils/sound.ts';
import { AVATAR_ICON_MAP, PlayerAvatar } from './PlayerAvatar.tsx';

interface DailyWheelPanelProps {
  account: AccountPublic;
  onSpinWheel: () => Promise<ActionResult<WheelSpinResult>>;
  onUpdateProfile: (patch: ProfileUpdatePatch) => Promise<ActionResult<AccountPublic>>;
  onGoToProfile: () => void;
  onNotify: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}

const CX = 160;
const CY = 160;
const R_OUTER = 148;
const R_WEDGE = 138;
const R_LABEL = 92;
const R_HUB = 28;
const WEDGE_COUNT = WHEEL_WEDGES.length;
const WEDGE_DEG = 360 / WEDGE_COUNT;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeWedge(index: number): string {
  const startAngle = index * WEDGE_DEG;
  const endAngle = (index + 1) * WEDGE_DEG;
  const start = polarToCartesian(CX, CY, R_WEDGE, endAngle);
  const end = polarToCartesian(CX, CY, R_WEDGE, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${CX} ${CY} L ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${R_WEDGE} ${R_WEDGE} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)} Z`;
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const DailyWheelPanel: React.FC<DailyWheelPanelProps> = ({
  account,
  onSpinWheel,
  onUpdateProfile,
  onGoToProfile,
  onNotify,
}) => {
  const [rotation, setRotation] = useState(0);
  const [transitionMs, setTransitionMs] = useState(0);
  const [requesting, setRequesting] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [revealed, setRevealed] = useState<WheelSpinResult | null>(null);
  const [equipping, setEquipping] = useState(false);
  const [remainingMs, setRemainingMs] = useState(() => msUntilNextUtcMidnight());

  const timersRef = useRef<number[]>([]);
  const rotationRef = useRef(0);

  const clearTimers = () => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  useEffect(() => {
    if (account.canSpinWheelToday && !spinning) return;
    setRemainingMs(msUntilNextUtcMidnight());
    const id = window.setInterval(() => {
      setRemainingMs(msUntilNextUtcMidnight());
    }, 1000);
    return () => window.clearInterval(id);
  }, [account.canSpinWheelToday, spinning]);

  const handleSpin = async () => {
    if (!account.canSpinWheelToday || requesting || spinning) return;
    setRequesting(true);
    setRevealed(null);

    const res = await onSpinWheel();
    setRequesting(false);
    if (!res.ok || !res.data) {
      onNotify(res.error || 'Glücksrad konnte nicht gedreht werden.', 'error');
      return;
    }

    const result = res.data;
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const wedgeCenter = result.wedgeIndex * WEDGE_DEG + WEDGE_DEG / 2;
    const targetMod = (360 - (wedgeCenter % 360)) % 360;
    const currentMod = ((rotationRef.current % 360) + 360) % 360;
    const delta = (targetMod - currentMod + 360) % 360;
    const jitter = (Math.random() - 0.5) * 18;
    const extraSpins = reducedMotion ? 1 : 6;
    const nextRotation = rotationRef.current + extraSpins * 360 + delta + jitter;

    rotationRef.current = nextRotation;
    setSpinning(true);

    clearTimers();
    if (reducedMotion) {
      setTransitionMs(0);
      setRotation(nextRotation);
      const t = window.setTimeout(() => {
        setSpinning(false);
        setRevealed(result);
        if (result.reward) soundFX.playKrillion();
        else soundFX.playVictory();
      }, 120);
      timersRef.current.push(t);
      return;
    }

    setTransitionMs(4200);
    setRotation(nextRotation);

    const tickCount = 20;
    for (let k = 1; k <= tickCount; k++) {
      const delay = Math.round(Math.pow(k / tickCount, 1.85) * 3950);
      timersRef.current.push(window.setTimeout(() => soundFX.playTick(), delay));
    }

    timersRef.current.push(
      window.setTimeout(() => {
        setSpinning(false);
        setRevealed(result);
        if (result.reward || result.wedge.kind === 'special') {
          soundFX.playKrillion();
        } else {
          soundFX.playVictory();
        }
      }, 4260)
    );
  };

  const handleEquip = async (reward: RewardDefinition) => {
    setEquipping(true);
    let patch: ProfileUpdatePatch;
    if (reward.kind === 'pet') {
      patch = { equippedPet: reward.value as PetId };
    } else if (reward.kind === 'icon') {
      patch = { avatar: reward.value as AvatarId, useCustomAvatar: false };
    } else if (reward.kind === 'animation') {
      patch = { avatarAnimation: reward.value as AvatarAnimationId };
    } else {
      patch = { avatarFrame: reward.value as AvatarFrameId };
    }
    const res = await onUpdateProfile(patch);
    setEquipping(false);
    if (res.ok) {
      onNotify(`${reward.label} ausgerüstet!`, 'success');
    } else {
      onNotify(res.error || 'Ausrüsten fehlgeschlagen.', 'error');
    }
  };

  const displayedStreak = spinning ? Math.max(0, account.wheelStreak - 1) : account.wheelStreak;
  const streakStep =
    displayedStreak > 0 && displayedStreak % WHEEL_STREAK_BONUS_INTERVAL === 0
      ? WHEEL_STREAK_BONUS_INTERVAL
      : displayedStreak % WHEEL_STREAK_BONUS_INTERVAL;

  const canSpin = account.canSpinWheelToday && !spinning && !requesting;
  const activeCustomUrl = account.useCustomAvatar ? account.customAvatarUrl : undefined;

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center bg-[#0B1022] border border-slate-800 rounded-2xl p-6 sm:p-8">
        {/* Interactive SVG Wheel */}
        <div className="lg:col-span-6 flex flex-col items-center justify-center">
          <div className="relative w-full max-w-[320px] aspect-square select-none">
            {/* Fixed 12 o'clock pointer */}
            <div
              aria-hidden="true"
              className="absolute left-1/2 -top-2 -translate-x-1/2 z-20 drop-shadow-[0_4px_10px_rgba(0,0,0,0.65)]"
            >
              <svg width="28" height="32" viewBox="0 0 28 32" fill="none">
                <path
                  d="M14 30L3 8C1.8 5.6 3.5 2.5 6.2 2.5H21.8C24.5 2.5 26.2 5.6 25 8L14 30Z"
                  fill="#FCD34D"
                  stroke="#050814"
                  strokeWidth="2.5"
                />
                <circle cx="14" cy="9" r="3" fill="#050814" />
              </svg>
            </div>

            <svg
              viewBox="0 0 320 320"
              className="w-full h-full drop-shadow-[0_18px_36px_rgba(0,0,0,0.55)]"
              role="img"
              aria-label="Tägliches Glücksrad mit 8 Preisfeldern"
            >
              {/* Static outer rim */}
              <circle cx={CX} cy={CY} r={R_OUTER} fill="#070B18" stroke="#334155" strokeWidth="4" />
              <circle cx={CX} cy={CY} r={R_OUTER - 5} fill="none" stroke="#1E293B" strokeWidth="2" />

              {/* Rotating wedge group */}
              <g
                style={{
                  transform: `rotate(${rotation}deg)`,
                  transformOrigin: `${CX}px ${CY}px`,
                  transition:
                    transitionMs > 0
                      ? `transform ${transitionMs}ms cubic-bezier(0.15, 0.85, 0.15, 1)`
                      : 'none',
                  willChange: spinning ? 'transform' : 'auto',
                }}
              >
                {WHEEL_WEDGES.map((wedge, i) => {
                  const midAngle = i * WEDGE_DEG + WEDGE_DEG / 2;
                  const pos = polarToCartesian(CX, CY, R_LABEL, midAngle);
                  const dotPos = polarToCartesian(CX, CY, R_WEDGE - 7, i * WEDGE_DEG);
                  const isSpecial = wedge.kind === 'special';
                  return (
                    <g key={wedge.id}>
                      <path
                        d={describeWedge(i)}
                        fill={wedge.color}
                        stroke="#050814"
                        strokeWidth="2"
                      />
                      <circle cx={dotPos.x} cy={dotPos.y} r="3" fill={wedge.accent} opacity="0.85" />
                      <text
                        x={pos.x}
                        y={pos.y}
                        fill={isSpecial ? '#FEF08A' : wedge.accent}
                        fontSize={isSpecial ? '12.5' : '11.5'}
                        fontWeight="800"
                        textAnchor="middle"
                        dominantBaseline="middle"
                        transform={`rotate(${midAngle}, ${pos.x.toFixed(1)}, ${pos.y.toFixed(1)})`}
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        {wedge.shortLabel}
                      </text>
                    </g>
                  );
                })}
                <circle
                  cx={CX}
                  cy={CY}
                  r={R_WEDGE}
                  fill="none"
                  stroke="#00F5D4"
                  strokeOpacity="0.28"
                  strokeWidth="2"
                />
              </g>

              {/* Center hub */}
              <circle cx={CX} cy={CY} r={R_HUB} fill="#050814" stroke="#FCD34D" strokeWidth="3" />
              <circle cx={CX} cy={CY} r={R_HUB - 8} fill="#0B1022" stroke="#334155" strokeWidth="1.5" />
              <text
                x={CX}
                y={CY + 1}
                fill="#FCD34D"
                fontSize="12"
                fontWeight="800"
                textAnchor="middle"
                dominantBaseline="middle"
              >
                ★
              </text>
            </svg>
          </div>
        </div>

        {/* Controls, Streak & Result */}
        <div className="lg:col-span-6 flex flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <h2 className="text-2xl font-extrabold text-slate-50 tracking-tight">
              Tägliches Glücksrad
            </h2>
            <p className="text-sm text-slate-400">
              Ein kostenloser Dreh pro Tag (Reset um 00:00 UTC) – gewinne XP, Rubbellose oder
              exklusive Tiefsee-Belohnungen.
            </p>
          </div>

          {/* 3-day streak */}
          <div className="flex flex-col gap-2 py-3.5 border-y border-slate-800/80">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-slate-200">
                <Flame className="w-4 h-4 text-amber-300" />
                Dreh-Serie: <span className="font-mono tabular-nums text-amber-300">{displayedStreak}</span>
              </span>
              <span className="text-slate-400 font-mono tabular-nums">
                {streakStep}/{WHEEL_STREAK_BONUS_INTERVAL} für +1 Bonus-Los
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {Array.from({ length: WHEEL_STREAK_BONUS_INTERVAL }).map((_, idx) => (
                <div
                  key={idx}
                  className={`h-2 rounded-full transition-colors ${
                    idx < streakStep ? 'bg-amber-300' : 'bg-slate-800'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Spin button or countdown */}
          {canSpin ? (
            <button
              type="button"
              onClick={() => void handleSpin()}
              className="w-full sm:w-auto self-start px-7 py-3.5 rounded-xl bg-gradient-to-r from-[#00F5D4] to-cyan-400 hover:brightness-110 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-2 transition-all shadow-lg shadow-cyan-500/20"
            >
              <Sparkles className="w-4 h-4" />
              <span>Jetzt kostenlos drehen</span>
            </button>
          ) : requesting || spinning ? (
            <button
              type="button"
              disabled
              className="w-full sm:w-auto self-start px-7 py-3.5 rounded-xl bg-slate-800 text-slate-300 font-bold text-sm inline-flex items-center justify-center gap-2 cursor-wait"
            >
              <Loader2 className="w-4 h-4 animate-spin text-[#00F5D4]" />
              <span>{requesting ? 'Wird gestartet...' : 'Das Rad dreht sich...'}</span>
            </button>
          ) : (
            <div className="flex flex-col gap-1">
              <div className="inline-flex items-center gap-2 text-sm font-bold text-slate-200">
                <Clock className="w-4 h-4 text-slate-400" />
                <span>Nächster Dreh in</span>
                <span className="font-mono tabular-nums text-[#00F5D4]">
                  {formatCountdown(remainingMs)}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Komm morgen wieder, um deine Dreh-Serie fortzusetzen.
              </p>
            </div>
          )}

          {/* Revealed Spin Result */}
          {revealed && !spinning && (
            <div className="rounded-2xl bg-[#070B18] border border-amber-300/40 p-4 sm:p-5 flex flex-col gap-3">
              <div className="flex items-start gap-3.5">
                {revealed.reward ? (
                  <RewardThumb reward={revealed.reward} account={account} activeCustomUrl={activeCustomUrl} />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-amber-300/15 border border-amber-300/35 flex items-center justify-center shrink-0">
                    {revealed.ticketsGained > 0 ? (
                      <Gift className="w-6 h-6 text-amber-300" />
                    ) : revealed.bonusStarsGained > 0 ? (
                      <Star className="w-6 h-6 text-amber-300" />
                    ) : (
                      <Sparkles className="w-6 h-6 text-[#00F5D4]" />
                    )}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-amber-300">
                    {revealed.reward ? 'Spezialpreis gewonnen!' : 'Gewinn gutgeschrieben'}
                  </div>
                  <div className="text-lg font-extrabold text-slate-50 leading-snug">
                    {revealed.reward ? revealed.reward.label : revealed.wedge.label}
                  </div>
                  <div className="text-xs text-slate-300 font-mono tabular-nums flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
                    {revealed.xpGained > 0 && (
                      <span className="text-[#00F5D4]">+{revealed.xpGained} XP</span>
                    )}
                    {revealed.ticketsGained > 0 && (
                      <span className="text-amber-300">
                        +{revealed.ticketsGained}{' '}
                        {revealed.ticketsGained === 1 ? 'Rubbellos' : 'Rubbellose'}
                      </span>
                    )}
                    {revealed.bonusStarsGained > 0 && (
                      <span className="text-fuchsia-300">+{revealed.bonusStarsGained} Sterne</span>
                    )}
                  </div>
                  {revealed.streakBonusTicket && (
                    <p className="text-xs text-emerald-300 mt-1.5 font-semibold">
                      Serien-Bonus: +1 extra Rubbellos für {revealed.wheelStreak} Tage in Folge!
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {revealed.reward && (
                  <button
                    type="button"
                    disabled={equipping}
                    onClick={() => revealed.reward && void handleEquip(revealed.reward)}
                    className="px-4 py-2 rounded-xl bg-[#00F5D4] hover:bg-cyan-300 disabled:opacity-60 text-slate-950 font-extrabold text-xs transition-colors"
                  >
                    {equipping ? 'Rüste aus...' : 'Sofort ausrüsten'}
                  </button>
                )}
                {revealed.ticketsGained > 0 && (
                  <button
                    type="button"
                    onClick={onGoToProfile}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold text-xs transition-colors"
                  >
                    Rubbellos öffnen
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Exclusive Wheel Prizes */}
      <section className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-base font-bold text-slate-100">Exklusive Spezialpreise</h3>
          <span className="text-xs text-slate-400">
            Auf dem goldenen Spezial-Feld · keine Duplikate
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {WHEEL_EXCLUSIVE_REWARDS.map((reward) => {
            const owned = account.unlockedRewards.includes(reward.id);
            return (
              <div
                key={reward.id}
                className={`rounded-2xl border p-4 flex items-center gap-3 ${
                  owned
                    ? 'bg-[#0C1D2E]/80 border-[#00F5D4]/45'
                    : 'bg-[#0B1022] border-slate-800'
                }`}
              >
                <RewardThumb reward={reward} account={account} activeCustomUrl={activeCustomUrl} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-slate-100 truncate">{reward.label}</div>
                  <div className="text-[11px] font-semibold text-amber-300 flex items-center gap-1 mt-0.5">
                    {owned ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#00F5D4] shrink-0" />
                        <span className="text-[#00F5D4]">Erhalten</span>
                      </>
                    ) : (
                      <span>{REWARD_RARITY_LABELS[reward.rarity]}</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};

export const RewardThumb: React.FC<{
  reward: RewardDefinition;
  account?: AccountPublic | null;
  activeCustomUrl?: string;
}> = ({ reward, account, activeCustomUrl }) => {
  if (reward.kind === 'pet') {
    const src = PET_IMAGE_MAP[reward.value as PetId];
    return (
      <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#050814] border border-slate-700 shrink-0">
        <img
          src={src}
          alt={reward.label}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      </div>
    );
  }
  if (reward.kind === 'icon') {
    const avatarId = reward.value as AvatarId;
    const src = UNLOCKABLE_AVATAR_IMAGE_MAP[avatarId];
    const Icon = AVATAR_ICON_MAP[avatarId];
    return (
      <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#050814] border border-slate-700 flex items-center justify-center shrink-0">
        {src ? (
          <img
            src={src}
            alt={reward.label}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        ) : (
          Icon && <Icon className="w-6 h-6 text-amber-300" />
        )}
      </div>
    );
  }
  return (
    <PlayerAvatar
      name={account?.displayName || 'K'}
      color={account?.color || '#00F5D4'}
      avatar={account?.avatar || 'fish'}
      customAvatarUrl={reward.kind === 'frame' ? activeCustomUrl : undefined}
      avatarAnimation={reward.kind === 'animation' ? (reward.value as AvatarAnimationId) : undefined}
      avatarFrame={reward.kind === 'frame' ? (reward.value as AvatarFrameId) : undefined}
      size="md"
    />
  );
};

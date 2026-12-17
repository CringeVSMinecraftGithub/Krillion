import React, { useEffect, useState } from 'react';
import {
  Check,
  Gift,
  Info,
  Loader2,
  Lock,
  LogIn,
  ScrollText,
  Sparkles,
  Star,
  Trophy,
} from 'lucide-react';
import type { ActionResult, ProfileUpdatePatch } from '../hooks/useAuthAndSocial.ts';
import {
  BATTLE_PASS_SEASON_NAME,
  BATTLE_PASS_TIERS,
  REWARD_BY_ID,
  REWARD_RARITY_LABELS,
  WHEEL_EXCLUSIVE_REWARDS,
} from '../shared/progression.ts';
import type {
  AccountPublic,
  BattlePassTierDefinition,
  PlayerQuestState,
  RewardDefinition,
  RewardKind,
  RewardRarity,
  WheelSpinResult,
} from '../shared/types.ts';
import { soundFX } from '../utils/sound.ts';
import { DailyWheelPanel, RewardThumb } from './DailyWheelPanel.tsx';

export type PassSubTab = 'pass' | 'quests' | 'wheel';

interface PassAndWheelViewProps {
  account: AccountPublic | null;
  initialSubTab?: PassSubTab;
  onGoToProfile: () => void;
  onSpinWheel: () => Promise<ActionResult<WheelSpinResult>>;
  onClaimQuest: (
    questId: string
  ) => Promise<ActionResult<{ quest: PlayerQuestState; xpGained: number; ticketsGained: number }>>;
  onClaimBattlePassTier: (
    tier: number
  ) => Promise<
    ActionResult<{
      tier: number;
      reward: RewardDefinition | null;
      ticketsGained: number;
      bonusStarsGained: number;
    }>
  >;
  onUpdateProfile: (patch: ProfileUpdatePatch) => Promise<ActionResult<AccountPublic>>;
  onNotify: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}

const KIND_LABELS: Record<RewardKind, string> = {
  pet: 'Haustier',
  icon: 'Spieler-Icon',
  animation: 'Animation',
  frame: 'Rahmen',
};

const RARITY_COLOR: Record<RewardRarity, string> = {
  selten: 'text-sky-300',
  episch: 'text-violet-300',
  legendaer: 'text-amber-300',
};

function tierCaption(tier: BattlePassTierDefinition): { text: string; className: string } {
  const reward = tier.rewardId ? REWARD_BY_ID[tier.rewardId] : undefined;
  if (reward) {
    return {
      text: `${KIND_LABELS[reward.kind]} · ${REWARD_RARITY_LABELS[reward.rarity]}`,
      className: RARITY_COLOR[reward.rarity],
    };
  }
  const count = tier.tickets ?? 1;
  return {
    text: count === 1 ? 'Rubbellos' : `${count} Rubbellose`,
    className: 'text-amber-300',
  };
}

export const PassAndWheelView: React.FC<PassAndWheelViewProps> = ({
  account,
  initialSubTab = 'pass',
  onGoToProfile,
  onSpinWheel,
  onClaimQuest,
  onClaimBattlePassTier,
  onUpdateProfile,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<PassSubTab>(initialSubTab);
  const [busyTier, setBusyTier] = useState<number | null>(null);
  const [busyQuestId, setBusyQuestId] = useState<string | null>(null);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  // ==================== SIGNED-OUT PREVIEW ====================
  if (!account) {
    const highlightTiers = BATTLE_PASS_TIERS.filter((t) => t.highlight);
    return (
      <div className="max-w-5xl mx-auto w-full flex flex-col gap-7">
        <section className="rounded-3xl border border-cyan-500/25 bg-gradient-to-br from-[#0E1730] via-[#0B1022] to-[#13112A] p-6 sm:p-9 flex flex-col gap-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-5">
            <div className="flex flex-col gap-2 max-w-2xl">
              <div className="text-xs font-bold tracking-wide text-[#00F5D4]">
                Saison 1 · 20 Stufen · Kostenlos spielbar
              </div>
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-50">
                {BATTLE_PASS_SEASON_NAME}
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed">
                Sammle XP über echte Partien, Tages- und Wochenquests sowie das tägliche Glücksrad.
                Schalte exklusive Begleiter, Rahmen, Animationen, Icons und Rubbellose frei.
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToProfile}
              className="w-full sm:w-auto px-6 py-3 rounded-xl bg-gradient-to-r from-[#00F5D4] to-cyan-400 hover:brightness-110 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-2 shrink-0 transition-all shadow-lg shadow-cyan-500/20"
            >
              <LogIn className="w-4 h-4" />
              <span>Anmelden / Konto erstellen</span>
            </button>
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-base font-bold text-slate-100">Battle-Pass-Highlights</h2>
            <span className="text-xs text-slate-400">Aus 20 freischaltbaren Stufen</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {highlightTiers.map((t) => {
              const reward = t.rewardId ? REWARD_BY_ID[t.rewardId] : undefined;
              const cap = tierCaption(t);
              return (
                <div
                  key={t.tier}
                  className="rounded-2xl border border-amber-300/30 bg-[#0B1022] p-4 flex flex-col gap-3"
                >
                  <span className="text-[11px] font-mono tabular-nums font-bold text-amber-300">
                    Lv. {t.tier}
                  </span>
                  {reward ? (
                    <RewardThumb reward={reward} />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-amber-300/15 border border-amber-300/35 flex items-center justify-center">
                      <Gift className="w-6 h-6 text-amber-300" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-100 leading-snug">{t.label}</div>
                    <div className={`text-[11px] font-semibold mt-0.5 ${cap.className}`}>
                      {cap.text}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-base font-bold text-slate-100">Exklusiv am täglichen Glücksrad</h2>
            <span className="text-xs text-slate-400">1 kostenloser Dreh pro Tag</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {WHEEL_EXCLUSIVE_REWARDS.map((reward) => (
              <div
                key={reward.id}
                className="rounded-2xl border border-slate-800 bg-[#0B1022] p-4 flex items-center gap-3"
              >
                <RewardThumb reward={reward} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-slate-100 truncate">{reward.label}</div>
                  <div className={`text-[11px] font-semibold mt-0.5 ${RARITY_COLOR[reward.rarity]}`}>
                    {KIND_LABELS[reward.kind]} · {REWARD_RARITY_LABELS[reward.rarity]}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  // ==================== SIGNED-IN VIEW ====================
  const claimedSet = new Set(account.claimedBattlePassTiers);
  const claimableTiersCount = BATTLE_PASS_TIERS.filter(
    (t) => account.level >= t.tier && !claimedSet.has(t.tier)
  ).length;
  const readyQuestsCount = account.quests.filter(
    (q) => !q.claimed && q.progress >= q.target
  ).length;
  const unscratchedCount = account.scratchTickets.filter((t) => !t.scratched).length;
  const activeCustomUrl = account.useCustomAvatar ? account.customAvatarUrl : undefined;

  const xpPct =
    account.xpForNextLevel > 0
      ? Math.min(100, Math.round((account.xpIntoLevel / account.xpForNextLevel) * 100))
      : 0;

  const dailyQuests = account.quests.filter((q) => q.frequency === 'daily');
  const weeklyQuests = account.quests.filter((q) => q.frequency === 'weekly');

  const handleClaimTier = async (tierDef: BattlePassTierDefinition) => {
    if (busyTier !== null) return;
    setBusyTier(tierDef.tier);
    const res = await onClaimBattlePassTier(tierDef.tier);
    setBusyTier(null);
    if (!res.ok || !res.data) {
      onNotify(res.error || 'Stufe konnte nicht abgeholt werden.', 'error');
      return;
    }
    soundFX.playVictory();
    const parts: string[] = [];
    if (res.data.reward) parts.push(res.data.reward.label);
    if (res.data.ticketsGained > 0) {
      parts.push(
        `+${res.data.ticketsGained} ${res.data.ticketsGained === 1 ? 'Rubbellos' : 'Rubbellose'}`
      );
    }
    if (res.data.bonusStarsGained > 0) {
      parts.push(`+${res.data.bonusStarsGained} Sterne`);
    }
    onNotify(
      `Stufe ${tierDef.tier} abgeholt${parts.length > 0 ? `: ${parts.join(' · ')}` : '!'}`,
      'success'
    );
  };

  const handleClaimQuest = async (quest: PlayerQuestState) => {
    if (busyQuestId !== null) return;
    setBusyQuestId(quest.id);
    const res = await onClaimQuest(quest.id);
    setBusyQuestId(null);
    if (!res.ok || !res.data) {
      onNotify(res.error || 'Quest konnte nicht abgeholt werden.', 'error');
      return;
    }
    soundFX.playAccepted();
    const parts: string[] = [`+${res.data.xpGained} XP`];
    if (res.data.ticketsGained > 0) {
      parts.push(
        `+${res.data.ticketsGained} ${res.data.ticketsGained === 1 ? 'Rubbellos' : 'Rubbellose'}`
      );
    }
    onNotify(`Quest „${quest.title}“ abgeholt: ${parts.join(' · ')}`, 'success');
  };

  return (
    <div className="max-w-5xl mx-auto w-full flex flex-col gap-6">
      {/* Level & XP Header Band */}
      <section className="rounded-2xl border border-slate-800 bg-[#0B1022] p-5 sm:p-6 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-col gap-1 min-w-0">
            <div className="text-xs font-semibold text-[#00F5D4]">
              Saison 1 · {BATTLE_PASS_SEASON_NAME}
            </div>
            <div className="flex items-baseline gap-3 flex-wrap">
              <h1 className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-slate-50">
                Level {account.level}
              </h1>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                Gesamt {account.xp.toLocaleString('de-DE')} XP
              </span>
              {account.bonusStars > 0 && (
                <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums font-bold text-amber-300">
                  <Star className="w-3.5 h-3.5 fill-amber-300" />
                  {account.bonusStars}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onGoToProfile}
            className="self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#070B18] border border-slate-700 hover:border-amber-300/60 text-xs font-bold text-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            <Gift className={`w-4 h-4 ${unscratchedCount > 0 ? 'text-amber-300' : 'text-slate-400'}`} />
            <span>
              Rubbellose{' '}
              <span
                className={`font-mono tabular-nums ${
                  unscratchedCount > 0 ? 'text-amber-300' : 'text-slate-400'
                }`}
              >
                ({unscratchedCount})
              </span>
            </span>
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-400">
            <span>Fortschritt zu Level {account.level + 1}</span>
            <span className="text-slate-200 font-semibold">
              {account.xpIntoLevel.toLocaleString('de-DE')} /{' '}
              {account.xpForNextLevel.toLocaleString('de-DE')} XP
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#00F5D4] to-cyan-400 transition-all duration-300"
              style={{ width: `${xpPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* Sub-navigation */}
      <div className="flex items-center gap-6 border-b border-slate-800 text-sm font-semibold overflow-x-auto">
        <button
          type="button"
          onClick={() => setSubTab('pass')}
          className={`pb-3 inline-flex items-center gap-2 whitespace-nowrap border-b-2 transition-colors ${
            subTab === 'pass'
              ? 'border-[#00F5D4] text-[#00F5D4]'
              : 'border-transparent text-slate-400 hover:text-slate-100'
          }`}
        >
          <Trophy className="w-4 h-4" />
          <span>Battle Pass</span>
          {claimableTiersCount > 0 && (
            <span className="font-mono tabular-nums text-xs text-amber-300 font-extrabold">
              {claimableTiersCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab('quests')}
          className={`pb-3 inline-flex items-center gap-2 whitespace-nowrap border-b-2 transition-colors ${
            subTab === 'quests'
              ? 'border-[#00F5D4] text-[#00F5D4]'
              : 'border-transparent text-slate-400 hover:text-slate-100'
          }`}
        >
          <ScrollText className="w-4 h-4" />
          <span>Quests</span>
          {readyQuestsCount > 0 && (
            <span className="font-mono tabular-nums text-xs text-amber-300 font-extrabold">
              {readyQuestsCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab('wheel')}
          className={`pb-3 inline-flex items-center gap-2 whitespace-nowrap border-b-2 transition-colors ${
            subTab === 'wheel'
              ? 'border-[#00F5D4] text-[#00F5D4]'
              : 'border-transparent text-slate-400 hover:text-slate-100'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>Glücksrad</span>
          {account.canSpinWheelToday && (
            <span className="text-xs font-extrabold text-amber-300">Bereit</span>
          )}
        </button>
      </div>

      {/* ==================== TAB: BATTLE PASS ==================== */}
      {subTab === 'pass' && (
        <section className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-base font-bold text-slate-100">20 Belohnungsstufen</h2>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              {account.claimedBattlePassTiers.length}/{BATTLE_PASS_TIERS.length} abgeholt
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3">
            {BATTLE_PASS_TIERS.map((tierDef) => {
              const reward = tierDef.rewardId ? REWARD_BY_ID[tierDef.rewardId] : undefined;
              const claimed = claimedSet.has(tierDef.tier);
              const unlocked = account.level >= tierDef.tier;
              const claimable = unlocked && !claimed;
              const isBusy = busyTier === tierDef.tier;
              const cap = tierCaption(tierDef);

              return (
                <div
                  key={tierDef.tier}
                  className={`rounded-2xl border p-4 flex flex-col gap-3 transition-colors ${
                    claimable
                      ? 'bg-[#0C1D2E]/90 border-[#00F5D4]'
                      : claimed
                        ? 'bg-[#0B1022]/80 border-slate-800'
                        : tierDef.highlight
                          ? 'bg-[#0B1022] border-amber-300/35'
                          : 'bg-[#070B18] border-slate-800/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-xs font-mono tabular-nums font-extrabold ${
                        claimable
                          ? 'text-[#00F5D4]'
                          : tierDef.highlight
                            ? 'text-amber-300'
                            : 'text-slate-400'
                      }`}
                    >
                      Lv. {tierDef.tier}
                    </span>
                    {tierDef.highlight && !claimed && (
                      <span className="text-[10px] font-bold text-amber-300">Highlight</span>
                    )}
                  </div>

                  <div className={unlocked || claimed ? '' : 'opacity-65'}>
                    {reward ? (
                      <RewardThumb
                        reward={reward}
                        account={account}
                        activeCustomUrl={activeCustomUrl}
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-amber-300/15 border border-amber-300/35 flex items-center justify-center shrink-0">
                        <Gift className="w-6 h-6 text-amber-300" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-100 leading-snug">
                      {tierDef.label}
                    </div>
                    <div className={`text-[11px] font-semibold mt-0.5 ${cap.className}`}>
                      {cap.text}
                    </div>
                  </div>

                  <div className="mt-auto pt-1">
                    {claimed ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#00F5D4]/85">
                        <Check className="w-3.5 h-3.5" />
                        <span>Abgeholt</span>
                      </span>
                    ) : claimable ? (
                      <button
                        type="button"
                        disabled={busyTier !== null}
                        onClick={() => void handleClaimTier(tierDef)}
                        className="w-full py-2 rounded-xl bg-[#00F5D4] hover:bg-cyan-300 disabled:opacity-60 text-slate-950 font-extrabold text-xs inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        {isBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>Abholen</span>
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-slate-500">
                        <Lock className="w-3.5 h-3.5" />
                        <span>Ab Lv. {tierDef.tier}</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ==================== TAB: QUESTS ==================== */}
      {subTab === 'quests' && (
        <div className="flex flex-col gap-6">
          <div className="rounded-xl border border-slate-800 bg-[#0B1022]/80 px-4 py-3 flex items-center gap-2.5 text-xs text-slate-300">
            <Info className="w-4 h-4 text-[#00F5D4] shrink-0" />
            <span>Fortschritt zählt nur in echten Partien – nicht im Übungsmodus.</span>
          </div>

          <QuestSection
            title="Tagesquests"
            subtitle="Wechseln täglich um 00:00 UTC"
            quests={dailyQuests}
            busyQuestId={busyQuestId}
            onClaim={handleClaimQuest}
          />

          <QuestSection
            title="Wochenquests"
            subtitle="Wechseln montags um 00:00 UTC · inklusive Rubbellos"
            quests={weeklyQuests}
            busyQuestId={busyQuestId}
            onClaim={handleClaimQuest}
          />
        </div>
      )}

      {/* ==================== TAB: DAILY WHEEL ==================== */}
      {subTab === 'wheel' && (
        <DailyWheelPanel
          account={account}
          onSpinWheel={onSpinWheel}
          onUpdateProfile={onUpdateProfile}
          onGoToProfile={onGoToProfile}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};

const QuestSection: React.FC<{
  title: string;
  subtitle: string;
  quests: PlayerQuestState[];
  busyQuestId: string | null;
  onClaim: (quest: PlayerQuestState) => Promise<void>;
}> = ({ title, subtitle, quests, busyQuestId, onClaim }) => (
  <section className="flex flex-col gap-3">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-base font-bold text-slate-100">{title}</h2>
      <span className="text-xs text-slate-400">{subtitle}</span>
    </div>
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
      {quests.map((q) => {
        const clamped = Math.min(q.target, q.progress);
        const pct = q.target > 0 ? Math.min(100, Math.round((clamped / q.target) * 100)) : 0;
        const ready = q.progress >= q.target && !q.claimed;
        const isBusy = busyQuestId === q.id;

        return (
          <div
            key={q.id}
            className={`rounded-2xl border p-4 flex flex-col gap-3 ${
              ready
                ? 'bg-[#0C1D2E]/90 border-[#00F5D4]'
                : q.claimed
                  ? 'bg-[#0B1022]/70 border-slate-800'
                  : 'bg-[#0B1022] border-slate-800'
            }`}
          >
            <div className="flex flex-col gap-0.5">
              <h3 className="text-sm font-bold text-slate-100">{q.title}</h3>
              <p className="text-xs text-slate-400">{q.description}</p>
            </div>

            <div className="flex flex-col gap-1.5 mt-auto">
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                <span className={ready || q.claimed ? 'text-[#00F5D4] font-bold' : 'text-slate-300'}>
                  {clamped}/{q.target}
                </span>
                <span className="text-slate-300">
                  <span className="text-[#00F5D4] font-semibold">+{q.xpReward} XP</span>
                  {q.ticketReward > 0 && (
                    <span className="text-amber-300 font-semibold">
                      {' · '}+{q.ticketReward} {q.ticketReward === 1 ? 'Rubbellos' : 'Rubbellose'}
                    </span>
                  )}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    ready || q.claimed ? 'bg-[#00F5D4]' : 'bg-slate-500'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>

            <div className="pt-0.5">
              {q.claimed ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#00F5D4]/85">
                  <Check className="w-3.5 h-3.5" />
                  <span>Abgeholt</span>
                </span>
              ) : ready ? (
                <button
                  type="button"
                  disabled={busyQuestId !== null}
                  onClick={() => void onClaim(q)}
                  className="w-full py-2 rounded-xl bg-[#00F5D4] hover:bg-cyan-300 disabled:opacity-60 text-slate-950 font-extrabold text-xs inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  {isBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Abholen</span>
                </button>
              ) : (
                <span className="text-xs text-slate-500">In Arbeit</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  </section>
);

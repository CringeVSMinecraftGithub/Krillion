import {
  BASE_AVATAR_IDS,
  UNLOCKABLE_AVATAR_IDS,
  type AchievementDefinition,
  type AvatarAnimationId,
  type AvatarFrameId,
  type AvatarId,
  type BattlePassTierDefinition,
  type PetId,
  type QuestDefinition,
  type RewardDefinition,
  type RewardRarity,
  type TeamId,
  type WheelWedgeDefinition,
} from './types.ts';

export const BASE_AVATAR_SET = new Set<string>(BASE_AVATAR_IDS);
export const UNLOCKABLE_AVATAR_SET = new Set<string>(UNLOCKABLE_AVATAR_IDS);

export const TEAM_META: Record<TeamId, { name: string; color: string }> = {
  A: { name: 'Team Cyan', color: '#00F5D4' },
  B: { name: 'Team Koralle', color: '#FF2A85' },
};

export function isValidTeamId(raw: unknown): raw is TeamId {
  return raw === 'A' || raw === 'B';
}

export function otherTeamId(team: TeamId): TeamId {
  return team === 'A' ? 'B' : 'A';
}

const CUSTOM_AVATAR_URL_RE = /^\/api\/avatar\?id=[a-zA-Z0-9_-]{4,64}(&v=\d{1,20})?$/;

export function safeCustomAvatarUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return CUSTOM_AVATAR_URL_RE.test(trimmed) ? trimmed : undefined;
}

export const REWARD_RARITY_LABELS: Record<RewardRarity, string> = {
  selten: 'Selten',
  episch: 'Episch',
  legendaer: 'Legendär',
};

export const REWARD_CATALOG: RewardDefinition[] = [
  // ==================== PETS (8) ====================
  {
    id: 'pet_baby_seal',
    kind: 'pet',
    value: 'pet_baby_seal',
    label: 'Baby-Robbe',
    description: 'Schwebt als kleiner Begleiter neben deinem Profilbild.',
    rarity: 'episch',
    source: 'scratch',
  },
  {
    id: 'pet_sea_otter',
    kind: 'pet',
    value: 'pet_sea_otter',
    label: 'Seeotter',
    description: 'Treibt entspannt mit kleiner Perle an deiner Seite.',
    rarity: 'selten',
    source: 'scratch',
  },
  {
    id: 'pet_dumbo_octopus',
    kind: 'pet',
    value: 'pet_dumbo_octopus',
    label: 'Dumbo-Oktopus',
    description: 'Leuchtender Tiefsee-Freund mit weichen Ohrenflossen.',
    rarity: 'episch',
    source: 'scratch',
  },
  {
    id: 'pet_golden_axolotl',
    kind: 'pet',
    value: 'pet_golden_axolotl',
    label: 'Gold-Axolotl',
    description: 'Ein extrem seltener goldener Tiefsee-Begleiter.',
    rarity: 'legendaer',
    source: 'scratch',
  },
  {
    id: 'pet_penguin_chick',
    kind: 'pet',
    value: 'pet_penguin_chick',
    label: 'Pinguin-Küken',
    description: 'Flauschiger Polar-Begleiter mit türkisem Schal.',
    rarity: 'selten',
    source: 'battle_pass',
    battlePassTier: 5,
  },
  {
    id: 'pet_pufferfish',
    kind: 'pet',
    value: 'pet_pufferfish',
    label: 'Kugelfisch',
    description: 'Runder, freundlicher Begleiter mit goldenen Punkten.',
    rarity: 'episch',
    source: 'battle_pass',
    battlePassTier: 10,
  },
  {
    id: 'pet_seahorse',
    kind: 'pet',
    value: 'pet_seahorse',
    label: 'Korallen-Seepferdchen',
    description: 'Schimmerndes Seepferdchen in warmen Korallentönen.',
    rarity: 'episch',
    source: 'battle_pass',
    battlePassTier: 15,
  },
  {
    id: 'pet_moon_jelly',
    kind: 'pet',
    value: 'pet_moon_jelly',
    label: 'Mondqualle',
    description: 'Leuchtende Glücksrad-Spezialqualle aus der Tiefsee.',
    rarity: 'legendaer',
    source: 'wheel',
  },

  // ==================== SPECIAL PLAYER ICONS (12) ====================
  {
    id: 'icon_orca_crown',
    kind: 'icon',
    value: 'orca_crown',
    label: 'Kronen-Orca',
    description: 'Königlicher Orca mit goldener Krone als Spieler-Icon.',
    rarity: 'legendaer',
    source: 'scratch',
  },
  {
    id: 'icon_narwhal_star',
    kind: 'icon',
    value: 'narwhal_star',
    label: 'Sternen-Narwal',
    description: 'Funkelnder Narwal aus der Mitternachtszone.',
    rarity: 'episch',
    source: 'scratch',
  },
  {
    id: 'icon_kraken_king',
    kind: 'icon',
    value: 'kraken_king',
    label: 'Kraken-König',
    description: 'Legendäres Finale-Emblem des Saison-1-Battle-Pass.',
    rarity: 'legendaer',
    source: 'battle_pass',
    battlePassTier: 20,
  },
  {
    id: 'icon_manta_ray',
    kind: 'icon',
    value: 'manta_ray',
    label: 'Sternen-Manta',
    description: 'Seltener Glücksrad-Spezialpreis mit Sternbildern.',
    rarity: 'legendaer',
    source: 'wheel',
  },
  {
    id: 'icon_crown',
    kind: 'icon',
    value: 'crown',
    label: 'Tiefsee-Krone',
    description: 'Goldenes Kronen-Emblem für dein Spieler-Icon.',
    rarity: 'selten',
    source: 'scratch',
  },
  {
    id: 'icon_gem',
    kind: 'icon',
    value: 'gem',
    label: 'Meereskristall',
    description: 'Geschliffener Kristall als edles Spieler-Icon.',
    rarity: 'selten',
    source: 'scratch',
  },
  {
    id: 'icon_snowflake',
    kind: 'icon',
    value: 'snowflake',
    label: 'Eiskristall',
    description: 'Klare Schneeflocke aus arktischen Gewässern.',
    rarity: 'selten',
    source: 'scratch',
  },
  {
    id: 'icon_rocket',
    kind: 'icon',
    value: 'rocket',
    label: 'Tauchkapsel',
    description: 'Schnelles Tiefsee-Emblem für flotte Wortfinder.',
    rarity: 'episch',
    source: 'scratch',
  },
  {
    id: 'icon_skull',
    kind: 'icon',
    value: 'skull',
    label: 'Piraten-Emblem',
    description: 'Verwegenes Symbol für mutige Schatzsucher.',
    rarity: 'episch',
    source: 'scratch',
  },
  {
    id: 'icon_ship',
    kind: 'icon',
    value: 'ship',
    label: 'Geisterschiff',
    description: 'Klassisches Schiff-Emblem für echte Kapitäne.',
    rarity: 'selten',
    source: 'battle_pass',
    battlePassTier: 3,
  },
  {
    id: 'icon_moon',
    kind: 'icon',
    value: 'moon',
    label: 'Tiefseemond',
    description: 'Ruhige Mondsichel für nächtliche Runden.',
    rarity: 'selten',
    source: 'battle_pass',
    battlePassTier: 9,
  },
  {
    id: 'icon_swords',
    kind: 'icon',
    value: 'swords',
    label: 'Duell-Klingen',
    description: 'Gekreuzte Klingen für unerschrockene 1v1-Fans.',
    rarity: 'episch',
    source: 'battle_pass',
    battlePassTier: 13,
  },

  // ==================== AVATAR ANIMATIONS (9) ====================
  {
    id: 'anim_glow_pulse',
    kind: 'animation',
    value: 'glow_pulse',
    label: 'Biolumineszenz',
    description: 'Sanft pulsierendes Leuchten rund um deinen Avatar.',
    rarity: 'selten',
    source: 'scratch',
  },
  {
    id: 'anim_gold_shimmer',
    kind: 'animation',
    value: 'gold_shimmer',
    label: 'Goldschimmer',
    description: 'Ein feiner goldener Lichtstreifen gleitet über dein Icon.',
    rarity: 'episch',
    source: 'scratch',
  },
  {
    id: 'anim_aurora_ring',
    kind: 'animation',
    value: 'aurora_ring',
    label: 'Polarlicht-Ring',
    description: 'Langsam drehender Cyan-Magenta-Lichtring um dein Bild.',
    rarity: 'legendaer',
    source: 'scratch',
  },
  {
    id: 'anim_bubble_bob',
    kind: 'animation',
    value: 'bubble_bob',
    label: 'Tiefsee-Schwebe',
    description: 'Schwereloses sanftes Schweben wie im ruhigen Ozean.',
    rarity: 'selten',
    source: 'scratch',
  },
  {
    id: 'anim_coral_pulse',
    kind: 'animation',
    value: 'coral_pulse',
    label: 'Korallen-Puls',
    description: 'Warmer pulsierender Schein in Korallenrosa.',
    rarity: 'selten',
    source: 'battle_pass',
    battlePassTier: 6,
  },
  {
    id: 'anim_radar_sweep',
    kind: 'animation',
    value: 'radar_sweep',
    label: 'Sonar-Welle',
    description: 'Feiner expandierender Sonar-Ring um deinen Avatar.',
    rarity: 'episch',
    source: 'battle_pass',
    battlePassTier: 12,
  },
  {
    id: 'anim_frost_orbit',
    kind: 'animation',
    value: 'frost_orbit',
    label: 'Tiefsee-Wirbel',
    description: 'Gleichmäßig kreisender Ring in Smaragd und Eisblau.',
    rarity: 'episch',
    source: 'battle_pass',
    battlePassTier: 16,
  },
  {
    id: 'anim_supernova_halo',
    kind: 'animation',
    value: 'supernova_halo',
    label: 'Abyss-Halo',
    description: 'Strahlender gold-violetter Lichtkranz für Profis.',
    rarity: 'legendaer',
    source: 'battle_pass',
    battlePassTier: 18,
  },
  {
    id: 'anim_ice_shimmer',
    kind: 'animation',
    value: 'ice_shimmer',
    label: 'Polar-Schimmer',
    description: 'Eisblauer Glanzstreifen – exklusiv am Glücksrad.',
    rarity: 'episch',
    source: 'wheel',
  },

  // ==================== AVATAR FRAMES (7) ====================
  {
    id: 'frame_gold',
    kind: 'frame',
    value: 'frame_gold',
    label: 'Goldrahmen',
    description: 'Veredelt dein eigenes Profilbild oder Icon mit Goldrand.',
    rarity: 'episch',
    source: 'scratch',
  },
  {
    id: 'frame_prism',
    kind: 'frame',
    value: 'frame_prism',
    label: 'Prismarahmen',
    description: 'Schimmernder Doppelrand in Cyan und Koralle.',
    rarity: 'legendaer',
    source: 'scratch',
  },
  {
    id: 'frame_coral',
    kind: 'frame',
    value: 'frame_coral',
    label: 'Korallenrahmen',
    description: 'Leuchtender Rahmen in sattem Korallenpink.',
    rarity: 'selten',
    source: 'battle_pass',
    battlePassTier: 2,
  },
  {
    id: 'frame_emerald',
    kind: 'frame',
    value: 'frame_emerald',
    label: 'Kelp-Smaragd',
    description: 'Edler Doppelrand in tiefem Smaragdgrün.',
    rarity: 'selten',
    source: 'battle_pass',
    battlePassTier: 8,
  },
  {
    id: 'frame_abyss',
    kind: 'frame',
    value: 'frame_abyss',
    label: 'Abyss-Violett',
    description: 'Dunkler Kristallrahmen in Violett und Indigo.',
    rarity: 'episch',
    source: 'battle_pass',
    battlePassTier: 17,
  },
  {
    id: 'frame_imperial',
    kind: 'frame',
    value: 'frame_imperial',
    label: 'Kaiser-Platin',
    description: 'Hochglänzender Gold-Platin-Rahmen für Stufe 19.',
    rarity: 'legendaer',
    source: 'battle_pass',
    battlePassTier: 19,
  },
  {
    id: 'frame_frost',
    kind: 'frame',
    value: 'frame_frost',
    label: 'Eisglas-Rahmen',
    description: 'Klarer Kristallrand – exklusiv am Glücksrad.',
    rarity: 'episch',
    source: 'wheel',
  },
];

export const REWARD_BY_ID: Record<string, RewardDefinition> = Object.fromEntries(
  REWARD_CATALOG.map((r) => [r.id, r])
);

export const WHEEL_EXCLUSIVE_REWARDS = REWARD_CATALOG.filter((r) => r.source === 'wheel');

export const VALID_PET_IDS = new Set<PetId>([
  'pet_baby_seal',
  'pet_sea_otter',
  'pet_dumbo_octopus',
  'pet_golden_axolotl',
  'pet_penguin_chick',
  'pet_pufferfish',
  'pet_seahorse',
  'pet_moon_jelly',
]);

export const VALID_ANIMATION_IDS = new Set<AvatarAnimationId>([
  'glow_pulse',
  'gold_shimmer',
  'aurora_ring',
  'bubble_bob',
  'coral_pulse',
  'radar_sweep',
  'ice_shimmer',
  'frost_orbit',
  'supernova_halo',
]);

export const VALID_FRAME_IDS = new Set<AvatarFrameId>([
  'frame_gold',
  'frame_prism',
  'frame_coral',
  'frame_emerald',
  'frame_frost',
  'frame_abyss',
  'frame_imperial',
]);

export function hasUnlockedAvatar(unlockedRewards: readonly string[], avatarId: AvatarId): boolean {
  if (BASE_AVATAR_SET.has(avatarId)) return true;
  return unlockedRewards.includes(`icon_${avatarId}`);
}

export function hasUnlockedPet(unlockedRewards: readonly string[], petId: PetId): boolean {
  return unlockedRewards.includes(petId);
}

export function hasUnlockedAnimation(
  unlockedRewards: readonly string[],
  animId: AvatarAnimationId
): boolean {
  return unlockedRewards.includes(`anim_${animId}`);
}

export function hasUnlockedFrame(
  unlockedRewards: readonly string[],
  frameId: AvatarFrameId
): boolean {
  return unlockedRewards.includes(frameId);
}

export function getRewardSourceLabel(reward: RewardDefinition): string {
  if (reward.source === 'battle_pass' && reward.battlePassTier) {
    return `Battle Pass · Lv. ${reward.battlePassTier}`;
  }
  if (reward.source === 'wheel') {
    return 'Glücksrad-Spezial';
  }
  return 'Über Rubbellos';
}

export function pickWeightedReward(
  unlockedRewards: readonly string[],
  options?: { pool?: 'scratch' | 'wheel' | 'any'; randomFn?: () => number }
): RewardDefinition | null {
  const pool = options?.pool ?? 'scratch';
  const rand = options?.randomFn ?? Math.random;
  const owned = new Set(unlockedRewards);
  const candidates = REWARD_CATALOG.filter((r) => {
    if (owned.has(r.id)) return false;
    if (pool === 'any') return true;
    if (pool === 'wheel') return r.source === 'wheel';
    return !r.source || r.source === 'scratch' || r.source === 'any';
  });
  if (candidates.length === 0) return null;
  const weightOf = (rarity: RewardRarity): number =>
    rarity === 'selten' ? 50 : rarity === 'episch' ? 34 : 16;
  const total = candidates.reduce((sum, r) => sum + weightOf(r.rarity), 0);
  let roll = rand() * total;
  for (const r of candidates) {
    roll -= weightOf(r.rarity);
    if (roll <= 0) return r;
  }
  return candidates[candidates.length - 1];
}

// ==================== XP & LEVEL CURVE ====================

export const ACHIEVEMENT_XP_REWARD = 75;
export const WHEEL_STREAK_BONUS_INTERVAL = 3;

export function xpRequiredForNextLevel(level: number): number {
  const safeLevel = Math.max(1, Math.floor(level));
  return Math.min(800, 120 + (safeLevel - 1) * 40);
}

export function computeLevelProgress(totalXpRaw: number): {
  xp: number;
  level: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
  progressPct: number;
} {
  const xp = Math.max(0, Math.floor(Number(totalXpRaw) || 0));
  let level = 1;
  let remaining = xp;
  while (level < 500) {
    const needed = xpRequiredForNextLevel(level);
    if (remaining < needed) {
      return {
        xp,
        level,
        xpIntoLevel: remaining,
        xpForNextLevel: needed,
        progressPct: Math.min(100, Math.round((remaining / needed) * 100)),
      };
    }
    remaining -= needed;
    level += 1;
  }
  const capNeeded = xpRequiredForNextLevel(level);
  return { xp, level, xpIntoLevel: remaining, xpForNextLevel: capNeeded, progressPct: 100 };
}

// ==================== DATE HELPERS (UTC) ====================

export function getUtcDayKey(now = Date.now()): string {
  const d = new Date(now);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getPreviousUtcDayKey(now = Date.now()): string {
  return getUtcDayKey(now - 24 * 60 * 60 * 1000);
}

export function getUtcWeekKey(now = Date.now()): string {
  const d = new Date(now);
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((target.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${target.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function msUntilNextUtcMidnight(now = Date.now()): number {
  const d = new Date(now);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  return Math.max(0, next - now);
}

// ==================== DAILY & WEEKLY QUESTS ====================

export const DAILY_QUEST_POOL: QuestDefinition[] = [
  {
    key: 'd_play_1',
    frequency: 'daily',
    title: 'Aufwärmrunde',
    description: 'Beende 1 Mehrspieler-Partie.',
    metric: 'games_played',
    target: 1,
    xpReward: 80,
    ticketReward: 0,
  },
  {
    key: 'd_play_3',
    frequency: 'daily',
    title: 'Tiefsee-Session',
    description: 'Beende 3 Mehrspieler-Partien.',
    metric: 'games_played',
    target: 3,
    xpReward: 150,
    ticketReward: 0,
  },
  {
    key: 'd_words_8',
    frequency: 'daily',
    title: 'Wortschatz',
    description: 'Gib 8 gültige Antworten in Partien ab.',
    metric: 'correct_words',
    target: 8,
    xpReward: 90,
    ticketReward: 0,
  },
  {
    key: 'd_words_18',
    frequency: 'daily',
    title: 'Schnelltipper',
    description: 'Gib 18 gültige Antworten in Partien ab.',
    metric: 'correct_words',
    target: 18,
    xpReward: 160,
    ticketReward: 0,
  },
  {
    key: 'd_win_1',
    frequency: 'daily',
    title: 'Tagessieg',
    description: 'Gewinne 1 Partie (Solo oder Team).',
    metric: 'games_won',
    target: 1,
    xpReward: 150,
    ticketReward: 0,
  },
  {
    key: 'd_joker_1',
    frequency: 'daily',
    title: 'Clever gespielt',
    description: 'Setze 1 Joker in einer Partie ein.',
    metric: 'jokers_used',
    target: 1,
    xpReward: 100,
    ticketReward: 0,
  },
  {
    key: 'd_krillion_1',
    frequency: 'daily',
    title: 'Seltener Fang',
    description: 'Lande 1 Krillion-Wort in einer Partie.',
    metric: 'krillion_hits',
    target: 1,
    xpReward: 140,
    ticketReward: 0,
  },
  {
    key: 'd_depth_5k',
    frequency: 'daily',
    title: 'Abwärtskurs',
    description: 'Erreiche 5.000 m Tiefe in einer Partie.',
    metric: 'depth_5k',
    target: 1,
    xpReward: 120,
    ticketReward: 0,
  },
  {
    key: 'd_wheel_1',
    frequency: 'daily',
    title: 'Glücksdreh',
    description: 'Drehe heute einmal am Glücksrad.',
    metric: 'wheel_spins',
    target: 1,
    xpReward: 60,
    ticketReward: 0,
  },
  {
    key: 'd_scratch_1',
    frequency: 'daily',
    title: 'Rubbelspaß',
    description: 'Rubbel 1 Rubbellos im Profil auf.',
    metric: 'tickets_scratched',
    target: 1,
    xpReward: 60,
    ticketReward: 0,
  },
];

export const WEEKLY_QUEST_POOL: QuestDefinition[] = [
  {
    key: 'w_play_8',
    frequency: 'weekly',
    title: 'Wochen-Expedition',
    description: 'Beende diese Woche 8 Partien.',
    metric: 'games_played',
    target: 8,
    xpReward: 300,
    ticketReward: 1,
  },
  {
    key: 'w_words_60',
    frequency: 'weekly',
    title: 'Wortmeister',
    description: 'Gib diese Woche 60 gültige Antworten ab.',
    metric: 'correct_words',
    target: 60,
    xpReward: 350,
    ticketReward: 1,
  },
  {
    key: 'w_wins_3',
    frequency: 'weekly',
    title: 'Dreifach-Triumph',
    description: 'Gewinne diese Woche 3 Partien.',
    metric: 'games_won',
    target: 3,
    xpReward: 350,
    ticketReward: 1,
  },
  {
    key: 'w_team_1',
    frequency: 'weekly',
    title: 'Stark im Team',
    description: 'Gewinne diese Woche 1 Teamrunde.',
    metric: 'team_wins',
    target: 1,
    xpReward: 280,
    ticketReward: 1,
  },
  {
    key: 'w_joker_5',
    frequency: 'weekly',
    title: 'Joker-Meister',
    description: 'Setze diese Woche 5 Joker ein.',
    metric: 'jokers_used',
    target: 5,
    xpReward: 280,
    ticketReward: 1,
  },
  {
    key: 'w_krillion_3',
    frequency: 'weekly',
    title: 'Krillion-Jäger',
    description: 'Lande diese Woche 3 Krillion-Wörter.',
    metric: 'krillion_hits',
    target: 3,
    xpReward: 360,
    ticketReward: 1,
  },
  {
    key: 'w_wheel_4',
    frequency: 'weekly',
    title: 'Stammdreher',
    description: 'Drehe diese Woche 4× am Glücksrad.',
    metric: 'wheel_spins',
    target: 4,
    xpReward: 240,
    ticketReward: 1,
  },
];

function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function pickDeterministicQuests(
  pool: readonly QuestDefinition[],
  seedStr: string,
  count: number
): QuestDefinition[] {
  let seed = hashSeed(seedStr);
  const nextRand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const copy = [...pool];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  // Avoid picking two quests with the exact same metric in the same slot set
  const chosen: QuestDefinition[] = [];
  const usedMetrics = new Set<string>();
  for (const q of copy) {
    if (usedMetrics.has(q.metric)) continue;
    usedMetrics.add(q.metric);
    chosen.push(q);
    if (chosen.length >= count) break;
  }
  return chosen;
}

export function getActiveQuestDefinitions(now = Date.now()): {
  dayKey: string;
  weekKey: string;
  daily: QuestDefinition[];
  weekly: QuestDefinition[];
} {
  const dayKey = getUtcDayKey(now);
  const weekKey = getUtcWeekKey(now);
  return {
    dayKey,
    weekKey,
    daily: pickDeterministicQuests(DAILY_QUEST_POOL, `daily:${dayKey}`, 3),
    weekly: pickDeterministicQuests(WEEKLY_QUEST_POOL, `weekly:${weekKey}`, 2),
  };
}

// ==================== DAILY LUCKY WHEEL ====================

export const WHEEL_WEDGES: WheelWedgeDefinition[] = [
  {
    id: 'xp_75',
    kind: 'xp',
    label: '+75 XP',
    shortLabel: '75 XP',
    weight: 22,
    color: '#0F2E36',
    accent: '#00F5D4',
    xp: 75,
  },
  {
    id: 'ticket_1',
    kind: 'tickets',
    label: '1× Rubbellos',
    shortLabel: '1 Los',
    weight: 20,
    color: '#3A280A',
    accent: '#FCD34D',
    tickets: 1,
  },
  {
    id: 'xp_150',
    kind: 'xp',
    label: '+150 XP',
    shortLabel: '150 XP',
    weight: 16,
    color: '#0C2545',
    accent: '#38BDF8',
    xp: 150,
  },
  {
    id: 'ticket_xp',
    kind: 'ticket_xp',
    label: '1× Los + 100 XP',
    shortLabel: 'Los + XP',
    weight: 11,
    color: '#0B3328',
    accent: '#34D399',
    tickets: 1,
    xp: 100,
  },
  {
    id: 'xp_250',
    kind: 'xp',
    label: '+250 XP',
    shortLabel: '250 XP',
    weight: 12,
    color: '#1E1B4B',
    accent: '#A78BFA',
    xp: 250,
  },
  {
    id: 'ticket_2',
    kind: 'tickets',
    label: '2× Rubbellose',
    shortLabel: '2 Lose',
    weight: 7,
    color: '#43122C',
    accent: '#FB7185',
    tickets: 2,
  },
  {
    id: 'star_xp',
    kind: 'star_xp',
    label: '2× Stern + 200 XP',
    shortLabel: '2 ★ + XP',
    weight: 6,
    color: '#2E1065',
    accent: '#E879F9',
    bonusStars: 2,
    xp: 200,
  },
  {
    id: 'special',
    kind: 'special',
    label: 'Spezialpreis',
    shortLabel: 'Spezial!',
    weight: 6,
    color: '#4E2A06',
    accent: '#FBBF24',
  },
];

export function pickWheelWedge(randomFn: () => number = Math.random): {
  index: number;
  wedge: WheelWedgeDefinition;
} {
  const total = WHEEL_WEDGES.reduce((sum, w) => sum + w.weight, 0);
  let roll = randomFn() * total;
  for (let i = 0; i < WHEEL_WEDGES.length; i++) {
    roll -= WHEEL_WEDGES[i].weight;
    if (roll <= 0) return { index: i, wedge: WHEEL_WEDGES[i] };
  }
  const last = WHEEL_WEDGES.length - 1;
  return { index: last, wedge: WHEEL_WEDGES[last] };
}

// ==================== BATTLE PASS (SEASON 1) ====================

export const BATTLE_PASS_SEASON_ID = 's1';
export const BATTLE_PASS_SEASON_NAME = 'Tiefsee-Expedition';

export const BATTLE_PASS_TIERS: BattlePassTierDefinition[] = [
  { tier: 1, tickets: 1, label: '1× Rubbellos' },
  { tier: 2, rewardId: 'frame_coral', label: 'Korallenrahmen' },
  { tier: 3, rewardId: 'icon_ship', label: 'Geisterschiff' },
  { tier: 4, tickets: 1, label: '1× Rubbellos' },
  { tier: 5, rewardId: 'pet_penguin_chick', label: 'Pinguin-Küken', highlight: true },
  { tier: 6, rewardId: 'anim_coral_pulse', label: 'Korallen-Puls' },
  { tier: 7, tickets: 1, label: '1× Rubbellos' },
  { tier: 8, rewardId: 'frame_emerald', label: 'Kelp-Smaragd' },
  { tier: 9, rewardId: 'icon_moon', label: 'Tiefseemond' },
  { tier: 10, rewardId: 'pet_pufferfish', label: 'Kugelfisch', highlight: true },
  { tier: 11, tickets: 1, label: '1× Rubbellos' },
  { tier: 12, rewardId: 'anim_radar_sweep', label: 'Sonar-Welle' },
  { tier: 13, rewardId: 'icon_swords', label: 'Duell-Klingen' },
  { tier: 14, tickets: 2, label: '2× Rubbellose' },
  { tier: 15, rewardId: 'pet_seahorse', label: 'Korallen-Seepferdchen', highlight: true },
  { tier: 16, rewardId: 'anim_frost_orbit', label: 'Tiefsee-Wirbel' },
  { tier: 17, rewardId: 'frame_abyss', label: 'Abyss-Violett' },
  { tier: 18, rewardId: 'anim_supernova_halo', label: 'Abyss-Halo', highlight: true },
  { tier: 19, rewardId: 'frame_imperial', label: 'Kaiser-Platin', highlight: true },
  { tier: 20, rewardId: 'icon_kraken_king', tickets: 2, label: 'Kraken-König + 2 Lose', highlight: true },
];

export const BATTLE_PASS_BY_TIER: Record<number, BattlePassTierDefinition> = Object.fromEntries(
  BATTLE_PASS_TIERS.map((t) => [t.tier, t])
);

// ==================== ACHIEVEMENTS (22) ====================

export const ACHIEVEMENT_CATALOG: AchievementDefinition[] = [
  {
    id: 'first_match',
    title: 'Erster Tauchgang',
    description: 'Beende deine erste vollständige Partie.',
    target: 1,
    statKey: 'gamesPlayed',
  },
  {
    id: 'games_10',
    title: 'Dauertaucher',
    description: 'Beende insgesamt 10 Partien.',
    target: 10,
    statKey: 'gamesPlayed',
  },
  {
    id: 'games_25',
    title: 'Ozean-Veteran',
    description: 'Beende insgesamt 25 Partien.',
    target: 25,
    statKey: 'gamesPlayed',
  },
  {
    id: 'first_win',
    title: 'Tiefseesieger',
    description: 'Gewinne deine erste Partie.',
    target: 1,
    statKey: 'gamesWon',
  },
  {
    id: 'five_wins',
    title: 'Stammgast im Graben',
    description: 'Gewinne insgesamt 5 Partien.',
    target: 5,
    statKey: 'gamesWon',
  },
  {
    id: 'wins_15',
    title: 'Herrscher der Tiefe',
    description: 'Gewinne insgesamt 15 Partien.',
    target: 15,
    statKey: 'gamesWon',
  },
  {
    id: 'words_25',
    title: 'Wortgewandt',
    description: 'Gib 25 gültige Antworten insgesamt ab.',
    target: 25,
    statKey: 'correctWords',
  },
  {
    id: 'words_100',
    title: 'Lexikon der Tiefe',
    description: 'Gib 100 gültige Antworten insgesamt ab.',
    target: 100,
    statKey: 'correctWords',
  },
  {
    id: 'words_300',
    title: 'Wort-Enzyklopädie',
    description: 'Gib 300 gültige Antworten insgesamt ab.',
    target: 300,
    statKey: 'correctWords',
  },
  {
    id: 'krillion_hit',
    title: 'Krillion-Fund',
    description: 'Lande ein extrem seltenes Krillion-Wort.',
    target: 1,
    statKey: 'krillionHits',
  },
  {
    id: 'krillion_5',
    title: 'Schatzsucher',
    description: 'Lande insgesamt 5 Krillion-Wörter.',
    target: 5,
    statKey: 'krillionHits',
  },
  {
    id: 'streak_5',
    title: 'Im Strömungsrausch',
    description: 'Schaffe 5 richtige Antworten in Folge.',
    target: 5,
    statKey: 'bestStreak',
  },
  {
    id: 'streak_10',
    title: 'Unaufhaltsam',
    description: 'Schaffe 10 richtige Antworten in Folge.',
    target: 10,
    statKey: 'bestStreak',
  },
  {
    id: 'depth_10k',
    title: 'Zehntausender',
    description: 'Erreiche 10.000 m Tiefe in einer Partie.',
    target: 10000,
    statKey: 'bestDepthMeters',
  },
  {
    id: 'clutch_save',
    title: 'Letzte Sekunde',
    description: 'Rette einen Zug mit weniger als 1,5 Sekunden Restzeit.',
    target: 1,
    statKey: 'clutchSaves',
  },
  {
    id: 'team_win',
    title: 'Schwarmgeist',
    description: 'Gewinne eine Teamrunde gemeinsam mit deinem Team.',
    target: 1,
    statKey: 'teamWins',
  },
  {
    id: 'team_wins_5',
    title: 'Team-Kapitän',
    description: 'Gewinne insgesamt 5 Teamrunden.',
    target: 5,
    statKey: 'teamWins',
  },
  {
    id: 'first_friend',
    title: 'Tauchbuddy',
    description: 'Füge deinen ersten Freund hinzu.',
    target: 1,
    statKey: 'friendsCount',
  },
  {
    id: 'friends_3',
    title: 'Tauchcrew',
    description: 'Habe 3 Freunde gleichzeitig in deiner Liste.',
    target: 3,
    statKey: 'friendsCount',
  },
  {
    id: 'joker_5',
    title: 'Joker-Taktiker',
    description: 'Setze insgesamt 5 Joker im Spiel ein.',
    target: 5,
    statKey: 'jokersUsed',
  },
  {
    id: 'wheel_spins_7',
    title: 'Glückspilz',
    description: 'Drehe insgesamt 7× am täglichen Glücksrad.',
    target: 7,
    statKey: 'wheelSpins',
  },
  {
    id: 'quests_10',
    title: 'Auftragsprofi',
    description: 'Schließe insgesamt 10 Quests ab.',
    target: 10,
    statKey: 'questsCompleted',
  },
];

import {
  BASE_AVATAR_IDS,
  UNLOCKABLE_AVATAR_IDS,
  type AchievementDefinition,
  type AvatarAnimationId,
  type AvatarFrameId,
  type AvatarId,
  type PetId,
  type RewardDefinition,
  type RewardRarity,
  type TeamId,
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
  // Pets / companions
  {
    id: 'pet_baby_seal',
    kind: 'pet',
    value: 'pet_baby_seal',
    label: 'Baby-Robbe',
    description: 'Schwebt als kleiner Begleiter neben deinem Profilbild.',
    rarity: 'episch',
  },
  {
    id: 'pet_sea_otter',
    kind: 'pet',
    value: 'pet_sea_otter',
    label: 'Seeotter',
    description: 'Treibt entspannt mit kleiner Perle an deiner Seite.',
    rarity: 'selten',
  },
  {
    id: 'pet_dumbo_octopus',
    kind: 'pet',
    value: 'pet_dumbo_octopus',
    label: 'Dumbo-Oktopus',
    description: 'Leuchtender Tiefsee-Freund mit weichen Ohrenflossen.',
    rarity: 'episch',
  },
  {
    id: 'pet_golden_axolotl',
    kind: 'pet',
    value: 'pet_golden_axolotl',
    label: 'Gold-Axolotl',
    description: 'Ein extrem seltener goldener Tiefsee-Begleiter.',
    rarity: 'legendaer',
  },

  // Special player icons
  {
    id: 'icon_orca_crown',
    kind: 'icon',
    value: 'orca_crown',
    label: 'Kronen-Orca',
    description: 'Königlicher Orca mit goldener Krone als Spieler-Icon.',
    rarity: 'legendaer',
  },
  {
    id: 'icon_narwhal_star',
    kind: 'icon',
    value: 'narwhal_star',
    label: 'Sternen-Narwal',
    description: 'Funkelnder Narwal aus der Mitternachtszone.',
    rarity: 'episch',
  },
  {
    id: 'icon_crown',
    kind: 'icon',
    value: 'crown',
    label: 'Tiefsee-Krone',
    description: 'Goldenes Kronen-Emblem für dein Spieler-Icon.',
    rarity: 'selten',
  },
  {
    id: 'icon_gem',
    kind: 'icon',
    value: 'gem',
    label: 'Meereskristall',
    description: 'Geschliffener Kristall als edles Spieler-Icon.',
    rarity: 'selten',
  },

  // Special avatar animations
  {
    id: 'anim_glow_pulse',
    kind: 'animation',
    value: 'glow_pulse',
    label: 'Biolumineszenz',
    description: 'Sanft pulsierendes Leuchten rund um deinen Avatar.',
    rarity: 'selten',
  },
  {
    id: 'anim_gold_shimmer',
    kind: 'animation',
    value: 'gold_shimmer',
    label: 'Goldschimmer',
    description: 'Ein feiner goldener Lichtstreifen gleitet über dein Icon.',
    rarity: 'episch',
  },
  {
    id: 'anim_aurora_ring',
    kind: 'animation',
    value: 'aurora_ring',
    label: 'Polarlicht-Ring',
    description: 'Langsam drehender Cyan-Magenta-Lichtring um dein Bild.',
    rarity: 'legendaer',
  },
  {
    id: 'anim_bubble_bob',
    kind: 'animation',
    value: 'bubble_bob',
    label: 'Tiefsee-Schwebe',
    description: 'Schwereloses sanftes Schweben wie im ruhigen Ozean.',
    rarity: 'selten',
  },

  // Custom-icon frames (also great with uploaded profile photos!)
  {
    id: 'frame_gold',
    kind: 'frame',
    value: 'frame_gold',
    label: 'Goldrahmen',
    description: 'Veredelt dein eigenes Profilbild oder Icon mit Goldrand.',
    rarity: 'episch',
  },
  {
    id: 'frame_prism',
    kind: 'frame',
    value: 'frame_prism',
    label: 'Prismarahmen',
    description: 'Schimmernder Doppelrand in Cyan und Koralle.',
    rarity: 'legendaer',
  },
];

export const REWARD_BY_ID: Record<string, RewardDefinition> = Object.fromEntries(
  REWARD_CATALOG.map((r) => [r.id, r])
);

export const VALID_PET_IDS = new Set<PetId>([
  'pet_baby_seal',
  'pet_sea_otter',
  'pet_dumbo_octopus',
  'pet_golden_axolotl',
]);

export const VALID_ANIMATION_IDS = new Set<AvatarAnimationId>([
  'glow_pulse',
  'gold_shimmer',
  'aurora_ring',
  'bubble_bob',
]);

export const VALID_FRAME_IDS = new Set<AvatarFrameId>(['frame_gold', 'frame_prism']);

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

export function pickWeightedReward(unlockedRewards: readonly string[]): RewardDefinition | null {
  const owned = new Set(unlockedRewards);
  const candidates = REWARD_CATALOG.filter((r) => !owned.has(r.id));
  if (candidates.length === 0) return null;
  const weightOf = (rarity: RewardRarity): number =>
    rarity === 'selten' ? 50 : rarity === 'episch' ? 34 : 16;
  const total = candidates.reduce((sum, r) => sum + weightOf(r.rarity), 0);
  let roll = Math.random() * total;
  for (const r of candidates) {
    roll -= weightOf(r.rarity);
    if (roll <= 0) return r;
  }
  return candidates[candidates.length - 1];
}

export const ACHIEVEMENT_CATALOG: AchievementDefinition[] = [
  {
    id: 'first_match',
    title: 'Erster Tauchgang',
    description: 'Beende deine erste vollständige Partie.',
    target: 1,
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
    id: 'krillion_hit',
    title: 'Krillion-Fund',
    description: 'Lande ein extrem seltenes Krillion-Wort.',
    target: 1,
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
    id: 'first_friend',
    title: 'Tauchbuddy',
    description: 'Füge deinen ersten Freund hinzu.',
    target: 1,
    statKey: 'friendsCount',
  },
  {
    id: 'joker_5',
    title: 'Joker-Taktiker',
    description: 'Setze insgesamt 5 Joker im Spiel ein.',
    target: 5,
    statKey: 'jokersUsed',
  },
];

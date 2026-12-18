import {
  BASE_AVATAR_IDS,
  UNLOCKABLE_AVATAR_IDS,
  type AchievementDefinition,
  type AchievementId,
  type AvatarAnimationId,
  type AvatarFrameId,
  type AvatarId,
  type BattlePassTierDefinition,
  type ChestTierId,
  type PetId,
  type PlayerTitleId,
  type ProfileBannerId,
  type QuestDefinition,
  type RewardDefinition,
  type RewardRarity,
  type TeamId,
  type WheelWedgeDefinition,
} from './types.ts';

export const LOBBY_BASE_AVATAR_IDS = ['real_fish', 'seal'] as const satisfies readonly AvatarId[];
export const DEFAULT_LOBBY_AVATAR: AvatarId = 'real_fish';
export const DEFAULT_ADMIN_USERNAMES = ['beolerger'] as const;

export const BASE_AVATAR_SET = new Set<string>(BASE_AVATAR_IDS);
export const UNLOCKABLE_AVATAR_SET = new Set<string>(UNLOCKABLE_AVATAR_IDS);
export const LOBBY_BASE_AVATAR_SET = new Set<string>(LOBBY_BASE_AVATAR_IDS);

export const TEAM_META: Record<
  TeamId,
  { id: TeamId; name: string; shortName: string; color: string }
> = {
  A: { id: 'A', name: 'Team Koralle', shortName: 'Koralle', color: '#00F5D4' },
  B: { id: 'B', name: 'Team Tiefsee', shortName: 'Tiefsee', color: '#FF2A85' },
};

export function isValidTeamId(raw: unknown): raw is TeamId {
  return raw === 'A' || raw === 'B';
}

export function otherTeamId(team: TeamId): TeamId {
  return team === 'A' ? 'B' : 'A';
}

export function safeCustomAvatarUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 200) return undefined;
  if (!/^\/api\/avatar\?id=[A-Za-z0-9_-]{6,64}(?:&v=[A-Za-z0-9_-]{1,32})?$/.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

export const REWARD_RARITY_LABELS: Record<RewardRarity, string> = {
  selten: 'Selten',
  episch: 'Episch',
  legendaer: 'Legendär',
};

export const REWARD_CATALOG: RewardDefinition[] = [
  // 12 Unlockable Icons
  {
    id: 'icon_orca_crown',
    kind: 'icon',
    value: 'orca_crown',
    label: 'Kronen-Orca',
    description: 'Majestätischer Orca mit goldener Krone.',
    rarity: 'legendaer',
    source: 'battle_pass',
    battlePassTier: 10,
  },
  {
    id: 'icon_narwhal_star',
    kind: 'icon',
    value: 'narwhal_star',
    label: 'Sternen-Narwal',
    description: 'Einhorn der Tiefsee mit schimmerndem Sternenhorn.',
    rarity: 'episch',
    source: 'any',
  },
  {
    id: 'icon_kraken_king',
    kind: 'icon',
    value: 'kraken_king',
    label: 'Kraken-König',
    description: 'Der legendäre Herrscher über alle acht Tentakel.',
    rarity: 'legendaer',
    source: 'battle_pass',
    battlePassTier: 20,
  },
  {
    id: 'icon_manta_ray',
    kind: 'icon',
    value: 'manta_ray',
    label: 'Sternen-Manta',
    description: 'Eleganter Manta mit kosmischem Flügelmuster.',
    rarity: 'episch',
    source: 'wheel',
  },
  {
    id: 'icon_crown',
    kind: 'icon',
    value: 'crown',
    label: 'Tiefsee-Krone',
    description: 'Symbol für ungeschlagene Wort-Champions.',
    rarity: 'selten',
    source: 'scratch',
  },
  {
    id: 'icon_gem',
    kind: 'icon',
    value: 'gem',
    label: 'Meereskristall',
    description: 'Funkelnder Edelstein aus 10.000 Metern Tiefe.',
    rarity: 'selten',
    source: 'battle_pass',
    battlePassTier: 1,
  },
  {
    id: 'icon_ship',
    kind: 'icon',
    value: 'ship',
    label: 'Geisterschiff',
    description: 'Segelt lautlos durch den Nebel der Wort-Arena.',
    rarity: 'selten',
    source: 'scratch',
  },
  {
    id: 'icon_moon',
    kind: 'icon',
    value: 'moon',
    label: 'Tiefseemond',
    description: 'Leuchtet allen Nachteulen den Weg.',
    rarity: 'selten',
    source: 'scratch',
  },
  {
    id: 'icon_snowflake',
    kind: 'icon',
    value: 'snowflake',
    label: 'Eiskristall',
    description: 'Eiskalt bleiben, selbst bei 1 Sekunde Restzeit.',
    rarity: 'selten',
    source: 'battle_pass',
    battlePassTier: 4,
  },
  {
    id: 'icon_rocket',
    kind: 'icon',
    value: 'rocket',
    label: 'Tauchkapsel',
    description: 'Direktkurs in die allertiefsten Rekorde.',
    rarity: 'episch',
    source: 'battle_pass',
    battlePassTier: 14,
  },
  {
    id: 'icon_swords',
    kind: 'icon',
    value: 'swords',
    label: 'Duell-Klingen',
    description: 'Geschmiedet für packende 1v1-Herausforderungen.',
    rarity: 'episch',
    source: 'scratch',
  },
  {
    id: 'icon_skull',
    kind: 'icon',
    value: 'skull',
    label: 'Piraten-Emblem',
    description: 'Für furchtlose Tiefenräuber.',
    rarity: 'episch',
    source: 'scratch',
  },
  {
    id: 'icon_shark_cyber',
    kind: 'icon',
    value: 'shark_cyber',
    label: 'Riff-Hai',
    description: 'Schneller Jäger mit leuchtendem Tiefsee-Visier.',
    rarity: 'episch',
    source: 'any',
  },
  {
    id: 'icon_jelly_king',
    kind: 'icon',
    value: 'jelly_king',
    label: 'Kaiser-Qualle',
    description: 'Extrem seltene gekrönte Herrscherin der Strömung.',
    rarity: 'legendaer',
    source: 'chest',
  },
  {
    id: 'icon_angelfish',
    kind: 'icon',
    value: 'angelfish',
    label: 'Skalar-Gold',
    description: 'Elegante gold-schwarze Riff-Ikone.',
    rarity: 'selten',
    source: 'any',
  },
  {
    id: 'icon_angler_deep',
    kind: 'icon',
    value: 'angler_deep',
    label: 'Laternenfisch',
    description: 'Bringt Licht in die allertiefsten Wort-Rätsel.',
    rarity: 'episch',
    source: 'chest',
  },

  // 8 Pets
  {
    id: 'pet_baby_seal',
    kind: 'pet',
    value: 'pet_baby_seal',
    label: 'Baby-Robbe',
    description: 'Flauschiger Begleiter, der jeden Treffer bejubelt.',
    rarity: 'episch',
    source: 'battle_pass',
    battlePassTier: 5,
  },
  {
    id: 'pet_sea_otter',
    kind: 'pet',
    value: 'pet_sea_otter',
    label: 'Seeotter',
    description: 'Entspannt treibender Glücksbringer mit Lieblingsmuschel.',
    rarity: 'selten',
    source: 'scratch',
  },
  {
    id: 'pet_dumbo_octopus',
    kind: 'pet',
    value: 'pet_dumbo_octopus',
    label: 'Dumbo-Oktopus',
    description: 'Kleiner Tiefsee-Flieger mit winzigen Ohrenflossen.',
    rarity: 'episch',
    source: 'scratch',
  },
  {
    id: 'pet_golden_axolotl',
    kind: 'pet',
    value: 'pet_golden_axolotl',
    label: 'Gold-Axolotl',
    description: 'Extrem seltener goldener Glücks-Begleiter.',
    rarity: 'legendaer',
    source: 'wheel',
  },
  {
    id: 'pet_penguin_chick',
    kind: 'pet',
    value: 'pet_penguin_chick',
    label: 'Pinguin-Küken',
    description: 'Watschelt tapfer an deiner Seite durch jede Runde.',
    rarity: 'episch',
    source: 'battle_pass',
    battlePassTier: 12,
  },
  {
    id: 'pet_pufferfish',
    kind: 'pet',
    value: 'pet_pufferfish',
    label: 'Kugelfisch',
    description: 'Plustert sich auf, sobald ein Doppelzug droht.',
    rarity: 'selten',
    source: 'scratch',
  },
  {
    id: 'pet_seahorse',
    kind: 'pet',
    value: 'pet_seahorse',
    label: 'Seepferdchen',
    description: 'Schwebt elegant durch die Strömung der Arena.',
    rarity: 'selten',
    source: 'battle_pass',
    battlePassTier: 8,
  },
  {
    id: 'pet_moon_jelly',
    kind: 'pet',
    value: 'pet_moon_jelly',
    label: 'Mondqualle',
    description: 'Leuchtende Begleiterin aus purer Biolumineszenz.',
    rarity: 'legendaer',
    source: 'battle_pass',
    battlePassTier: 18,
  },
  {
    id: 'pet_hermit_crab',
    kind: 'pet',
    value: 'pet_hermit_crab',
    label: 'Einsiedlerkrebs',
    description: 'Schleppt dein schönstes Muschelhaus durch jede Runde.',
    rarity: 'selten',
    source: 'any',
  },
  {
    id: 'pet_starfish',
    kind: 'pet',
    value: 'pet_starfish',
    label: 'Seestern',
    description: 'Kleiner korallenfarbener Glücksstern vom Meeresboden.',
    rarity: 'selten',
    source: 'shell',
  },
  {
    id: 'pet_clownfish',
    kind: 'pet',
    value: 'pet_clownfish',
    label: 'Clownfisch',
    description: 'Sorgt mit guter Laune für entspannte Runden.',
    rarity: 'episch',
    source: 'any',
  },
  {
    id: 'pet_turtle_baby',
    kind: 'pet',
    value: 'pet_turtle_baby',
    label: 'Mini-Schildkröte',
    description: 'Ruhig, treu und verliert nie den Überblick.',
    rarity: 'episch',
    source: 'chest',
  },

  // 9 Animations
  {
    id: 'anim_glow_pulse',
    kind: 'animation',
    value: 'glow_pulse',
    label: 'Cyan-Puls',
    description: 'Sanft pulsierendes Tiefsee-Leuchten rund um dein Bild.',
    rarity: 'selten',
    source: 'scratch',
  },
  {
    id: 'anim_gold_shimmer',
    kind: 'animation',
    value: 'gold_shimmer',
    label: 'Gold-Schimmer',
    description: 'Ein edler goldener Lichtstrahl gleitet über deinen Avatar.',
    rarity: 'episch',
    source: 'scratch',
  },
  {
    id: 'anim_aurora_ring',
    kind: 'animation',
    value: 'aurora_ring',
    label: 'Aurora-Ring',
    description: 'Rotierender Polarlicht-Kranz in Neonfarben.',
    rarity: 'legendaer',
    source: 'battle_pass',
    battlePassTier: 15,
  },
  {
    id: 'anim_bubble_bob',
    kind: 'animation',
    value: 'bubble_bob',
    label: 'Blasen-Schweben',
    description: 'Lässt deinen Avatar leicht wie im Wasser auf und ab treiben.',
    rarity: 'selten',
    source: 'battle_pass',
    battlePassTier: 3,
  },
  {
    id: 'anim_coral_pulse',
    kind: 'animation',
    value: 'coral_pulse',
    label: 'Korallen-Puls',
    description: 'Warmer Magenta-Schimmer für angriffslustige Runden.',
    rarity: 'selten',
    source: 'scratch',
  },
  {
    id: 'anim_radar_sweep',
    kind: 'animation',
    value: 'radar_sweep',
    label: 'Sonar-Welle',
    description: 'Sendet rhythmische Echolot-Ringe nach außen.',
    rarity: 'episch',
    source: 'battle_pass',
    battlePassTier: 7,
  },
  {
    id: 'anim_ice_shimmer',
    kind: 'animation',
    value: 'ice_shimmer',
    label: 'Eis-Glanz',
    description: 'Kühler kristalliner Lichtstreifen über deinem Icon.',
    rarity: 'episch',
    source: 'scratch',
  },
  {
    id: 'anim_frost_orbit',
    kind: 'animation',
    value: 'frost_orbit',
    label: 'Frost-Orbit',
    description: 'Eisiger Smaragd- und Himmelsblau-Ring im Dauerlauf.',
    rarity: 'episch',
    source: 'battle_pass',
    battlePassTier: 11,
  },
  {
    id: 'anim_supernova_halo',
    kind: 'animation',
    value: 'supernova_halo',
    label: 'Supernova-Halo',
    description: 'Exklusiver gold-violetter Lichtkranz vom Glücksrad.',
    rarity: 'legendaer',
    source: 'wheel',
  },
  {
    id: 'anim_ember_pulse',
    kind: 'animation',
    value: 'ember_pulse',
    label: 'Glut-Puls',
    description: 'Warmer vulkanischer Schimmer rund um deinen Avatar.',
    rarity: 'episch',
    source: 'any',
  },
  {
    id: 'anim_prism_wave',
    kind: 'animation',
    value: 'prism_wave',
    label: 'Prisma-Welle',
    description: 'Mehrfarbiger Lichtstreifen gleitet über dein Bild.',
    rarity: 'legendaer',
    source: 'chest',
  },
  {
    id: 'anim_void_orbit',
    kind: 'animation',
    value: 'void_orbit',
    label: 'Tiefsee-Orbit',
    description: 'Dunkel-violetter Kosmos-Ring für echte Veteranen.',
    rarity: 'legendaer',
    source: 'any',
  },

  // 7 Frames
  {
    id: 'frame_gold',
    kind: 'frame',
    value: 'frame_gold',
    label: 'Gold-Rahmen',
    description: 'Klassischer goldener Ehrenrahmen.',
    rarity: 'episch',
    source: 'battle_pass',
    battlePassTier: 9,
  },
  {
    id: 'frame_prism',
    kind: 'frame',
    value: 'frame_prism',
    label: 'Prisma-Rahmen',
    description: 'Doppelter Cyan-Magenta-Neonrahmen.',
    rarity: 'episch',
    source: 'scratch',
  },
  {
    id: 'frame_coral',
    kind: 'frame',
    value: 'frame_coral',
    label: 'Korallen-Rahmen',
    description: 'Leuchtender Rahmen in sattem Korallenpink.',
    rarity: 'selten',
    source: 'battle_pass',
    battlePassTier: 2,
  },
  {
    id: 'frame_emerald',
    kind: 'frame',
    value: 'frame_emerald',
    label: 'Smaragd-Rahmen',
    description: 'Doppelter tiefgrüner Meeresrahmen.',
    rarity: 'selten',
    source: 'scratch',
  },
  {
    id: 'frame_frost',
    kind: 'frame',
    value: 'frame_frost',
    label: 'Frost-Rahmen',
    description: 'Eisblauer Kristallrand mit sanftem Schimmer.',
    rarity: 'episch',
    source: 'battle_pass',
    battlePassTier: 6,
  },
  {
    id: 'frame_abyss',
    kind: 'frame',
    value: 'frame_abyss',
    label: 'Abyss-Rahmen',
    description: 'Mystischer violetter Rahmen aus der Tiefsee.',
    rarity: 'episch',
    source: 'battle_pass',
    battlePassTier: 16,
  },
  {
    id: 'frame_imperial',
    kind: 'frame',
    value: 'frame_imperial',
    label: 'Imperial-Rahmen',
    description: 'Legendärer Platin-Gold-Rahmen vom Glücksrad.',
    rarity: 'legendaer',
    source: 'wheel',
  },
  {
    id: 'frame_lava',
    kind: 'frame',
    value: 'frame_lava',
    label: 'Magma-Rahmen',
    description: 'Glühender Rahmen aus einem Unterseevulkan.',
    rarity: 'episch',
    source: 'chest',
  },
  {
    id: 'frame_pearl',
    kind: 'frame',
    value: 'frame_pearl',
    label: 'Perlmutt-Rahmen',
    description: 'Schlichter, edel schimmernder Perlenrahmen.',
    rarity: 'selten',
    source: 'shell',
  },
  {
    id: 'frame_nebula',
    kind: 'frame',
    value: 'frame_nebula',
    label: 'Nebel-Rahmen',
    description: 'Seltener violett-blauer Sternennebel-Rand.',
    rarity: 'legendaer',
    source: 'any',
  },

  // 10 Player Titles
  {
    id: 'title_diver',
    kind: 'title',
    value: 'title_diver',
    label: 'Tiefseetaucher',
    description: 'Zeigt deinen Titel unter dem Namen in Profil & Lobby.',
    rarity: 'selten',
    source: 'any',
  },
  {
    id: 'title_whisperer',
    kind: 'title',
    value: 'title_whisperer',
    label: 'Wortflüsterer',
    description: 'Für ruhige Spieler mit ungewöhnlichen Begriffen.',
    rarity: 'selten',
    source: 'any',
  },
  {
    id: 'title_shark',
    kind: 'title',
    value: 'title_shark',
    label: 'Reim-Hai',
    description: 'Schnappt blitzschnell nach jedem guten Wort.',
    rarity: 'selten',
    source: 'any',
  },
  {
    id: 'title_speed',
    kind: 'title',
    value: 'title_speed',
    label: 'Blitztipper',
    description: 'Schneller am Enter als die Uhr ticken kann.',
    rarity: 'selten',
    source: 'scratch',
  },
  {
    id: 'title_pearl',
    kind: 'title',
    value: 'title_pearl',
    label: 'Perlenjäger',
    description: 'Titel für eifrige Schatzsucher am Meeresgrund.',
    rarity: 'episch',
    source: 'shell',
  },
  {
    id: 'title_captain',
    kind: 'title',
    value: 'title_captain',
    label: 'Kapitän',
    description: 'Führt jede Crew sicher durch stürmische Runden.',
    rarity: 'episch',
    source: 'any',
  },
  {
    id: 'title_oracle',
    kind: 'title',
    value: 'title_oracle',
    label: 'Krill-Orakel',
    description: 'Kennt Wörter, an die sonst niemand denkt.',
    rarity: 'episch',
    source: 'chest',
  },
  {
    id: 'title_phantom',
    kind: 'title',
    value: 'title_phantom',
    label: 'Tiefsee-Phantom',
    description: 'Lautlos, treffsicher und schwer zu schlagen.',
    rarity: 'episch',
    source: 'any',
  },
  {
    id: 'title_legend',
    kind: 'title',
    value: 'title_legend',
    label: 'Wort-Legende',
    description: 'Äußerst seltener Ehrentitel für wahre Meister.',
    rarity: 'legendaer',
    source: 'any',
  },
  {
    id: 'title_emperor',
    kind: 'title',
    value: 'title_emperor',
    label: 'Kaiser der Tiefe',
    description: 'Legendärer Rang vom tiefsten Punkt des Ozeans.',
    rarity: 'legendaer',
    source: 'chest',
  },

  // 8 Profile Banners
  {
    id: 'banner_reef',
    kind: 'banner',
    value: 'banner_reef',
    label: 'Korallenriff',
    description: 'Sanfter Türkis-Korallen-Verlauf für dein Profil.',
    rarity: 'selten',
    source: 'any',
  },
  {
    id: 'banner_midnight',
    kind: 'banner',
    value: 'banner_midnight',
    label: 'Mitternachtszone',
    description: 'Tiefes Indigoblau mit ruhigem Schimmer.',
    rarity: 'selten',
    source: 'any',
  },
  {
    id: 'banner_arctic',
    kind: 'banner',
    value: 'banner_arctic',
    label: 'Eismeer',
    description: 'Kühles Gletscherblau für deinen Profilkopf.',
    rarity: 'selten',
    source: 'shell',
  },
  {
    id: 'banner_aurora',
    kind: 'banner',
    value: 'banner_aurora',
    label: 'Polarlicht',
    description: 'Leuchtender Smaragd- und Violett-Schleier.',
    rarity: 'episch',
    source: 'any',
  },
  {
    id: 'banner_volcano',
    kind: 'banner',
    value: 'banner_volcano',
    label: 'Unterseevulkan',
    description: 'Dunkler Basalt mit warmem Glut-Akzent.',
    rarity: 'episch',
    source: 'chest',
  },
  {
    id: 'banner_biolum',
    kind: 'banner',
    value: 'banner_biolum',
    label: 'Biolumineszenz',
    description: 'Geheimnisvolles Cyan-Violett der Tiefsee.',
    rarity: 'episch',
    source: 'any',
  },
  {
    id: 'banner_sunken',
    kind: 'banner',
    value: 'banner_sunken',
    label: 'Versunkenes Gold',
    description: 'Edler Gold-Schiefer-Schimmer für dein Profil.',
    rarity: 'legendaer',
    source: 'chest',
  },
  {
    id: 'banner_abyssal',
    kind: 'banner',
    value: 'banner_abyssal',
    label: 'Kaiser-Abyss',
    description: 'Legendärer Nacht- und Sternengold-Banner.',
    rarity: 'legendaer',
    source: 'wheel',
  },
];

export const REWARD_BY_ID: Record<string, RewardDefinition> = Object.fromEntries(
  REWARD_CATALOG.map((r) => [r.id, r])
);

export const WHEEL_EXCLUSIVE_REWARDS: RewardDefinition[] = REWARD_CATALOG.filter(
  (r) => r.source === 'wheel'
);

export const VALID_PET_IDS = new Set<PetId>(
  REWARD_CATALOG.filter((r) => r.kind === 'pet').map((r) => r.value as PetId)
);

export const VALID_ANIMATION_IDS = new Set<AvatarAnimationId>(
  REWARD_CATALOG.filter((r) => r.kind === 'animation').map((r) => r.value as AvatarAnimationId)
);

export const VALID_FRAME_IDS = new Set<AvatarFrameId>(
  REWARD_CATALOG.filter((r) => r.kind === 'frame').map((r) => r.value as AvatarFrameId)
);

export const VALID_TITLE_IDS = new Set<PlayerTitleId>(
  REWARD_CATALOG.filter((r) => r.kind === 'title').map((r) => r.value as PlayerTitleId)
);

export const VALID_BANNER_IDS = new Set<ProfileBannerId>(
  REWARD_CATALOG.filter((r) => r.kind === 'banner').map((r) => r.value as ProfileBannerId)
);

export const TITLE_LABELS: Record<PlayerTitleId, string> = {
  title_diver: 'Tiefseetaucher',
  title_whisperer: 'Wortflüsterer',
  title_shark: 'Reim-Hai',
  title_speed: 'Blitztipper',
  title_pearl: 'Perlenjäger',
  title_captain: 'Kapitän',
  title_oracle: 'Krill-Orakel',
  title_phantom: 'Tiefsee-Phantom',
  title_legend: 'Wort-Legende',
  title_emperor: 'Kaiser der Tiefe',
};

export const BANNER_STYLES: Record<
  ProfileBannerId,
  { label: string; gradient: string; accent: string }
> = {
  banner_reef: {
    label: 'Korallenriff',
    gradient: 'linear-gradient(125deg, rgba(13,148,136,0.34) 0%, rgba(15,23,42,0.85) 55%, rgba(244,63,94,0.22) 100%)',
    accent: '#2DD4BF',
  },
  banner_midnight: {
    label: 'Mitternachtszone',
    gradient: 'linear-gradient(125deg, rgba(30,58,138,0.42) 0%, rgba(11,17,33,0.9) 60%, rgba(79,70,229,0.26) 100%)',
    accent: '#60A5FA',
  },
  banner_arctic: {
    label: 'Eismeer',
    gradient: 'linear-gradient(125deg, rgba(56,189,248,0.3) 0%, rgba(12,24,44,0.88) 58%, rgba(186,230,253,0.18) 100%)',
    accent: '#7DD3FC',
  },
  banner_aurora: {
    label: 'Polarlicht',
    gradient: 'linear-gradient(125deg, rgba(16,185,129,0.3) 0%, rgba(15,23,42,0.85) 50%, rgba(168,85,247,0.32) 100%)',
    accent: '#34D399',
  },
  banner_volcano: {
    label: 'Unterseevulkan',
    gradient: 'linear-gradient(125deg, rgba(154,52,18,0.36) 0%, rgba(17,15,24,0.9) 55%, rgba(234,88,12,0.28) 100%)',
    accent: '#FB923C',
  },
  banner_biolum: {
    label: 'Biolumineszenz',
    gradient: 'linear-gradient(125deg, rgba(0,245,212,0.28) 0%, rgba(15,23,42,0.86) 52%, rgba(192,132,252,0.28) 100%)',
    accent: '#00F5D4',
  },
  banner_sunken: {
    label: 'Versunkenes Gold',
    gradient: 'linear-gradient(125deg, rgba(180,83,9,0.38) 0%, rgba(18,22,36,0.88) 52%, rgba(250,204,21,0.24) 100%)',
    accent: '#FACC15',
  },
  banner_abyssal: {
    label: 'Kaiser-Abyss',
    gradient: 'linear-gradient(125deg, rgba(88,28,135,0.4) 0%, rgba(10,14,28,0.92) 48%, rgba(234,179,8,0.3) 100%)',
    accent: '#FDE047',
  },
};

export const CHEST_CATALOG: Record<
  ChestTierId,
  { id: ChestTierId; label: string; cost: number; description: string; oddsHint: string }
> = {
  coral: {
    id: 'coral',
    label: 'Korallentruhe',
    cost: 100,
    description: 'Enthält Perlen, XP, ein Rubbellos oder mit etwas Glück ein Sammelstück.',
    oddsHint: '36 % Item · 22 % Los · 42 % XP/Perlen (Legendär sehr selten)',
  },
  abyss: {
    id: 'abyss',
    label: 'Tiefseetruhe',
    cost: 280,
    description: 'Garantiert ein neues Sammelstück (oder 2 Rubbellose, falls alles gesammelt).',
    oddsHint: '64 % Selten · 30 % Episch · 6 % Legendär',
  },
};

export const SCRATCH_TICKET_PEARL_COST = 65;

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

export function hasUnlockedTitle(unlockedRewards: readonly string[], titleId: PlayerTitleId): boolean {
  return unlockedRewards.includes(titleId);
}

export function hasUnlockedBanner(
  unlockedRewards: readonly string[],
  bannerId: ProfileBannerId
): boolean {
  return unlockedRewards.includes(bannerId);
}

export function getRewardSourceLabel(reward: RewardDefinition): string {
  if (reward.source === 'battle_pass') {
    return reward.battlePassTier ? `Battle Pass St. ${reward.battlePassTier}` : 'Battle Pass';
  }
  if (reward.source === 'wheel') return 'Glücksrad-Spezial';
  if (reward.source === 'chest') return 'Schatztruhe';
  if (reward.source === 'shell') return 'Muschel-Tauchen';
  if (reward.source === 'scratch') return 'Rubbellos';
  return 'Rubbellos / Truhe';
}

export const RARITY_WEIGHTS: Record<RewardRarity, number> = {
  selten: 76,
  episch: 20,
  legendaer: 4,
};

export function pickWeightedReward(
  pool: readonly RewardDefinition[],
  randomUnit: () => number = Math.random,
  weights: Record<RewardRarity, number> = RARITY_WEIGHTS
): RewardDefinition | null {
  if (pool.length === 0) return null;
  // Pick rarity bucket first (among buckets that exist in pool) so adding more items of one tier never dilutes legendaries unfairly or makes them too common.
  const buckets: RewardRarity[] = (['selten', 'episch', 'legendaer'] as const).filter((r) =>
    pool.some((item) => item.rarity === r)
  );
  if (buckets.length === 0) return pool[0];
  const totalWeight = buckets.reduce((sum, r) => sum + (weights[r] ?? 10), 0);
  let roll = Math.max(0, Math.min(0.9999999, randomUnit())) * totalWeight;
  let chosenRarity: RewardRarity = buckets[buckets.length - 1];
  for (const r of buckets) {
    roll -= weights[r] ?? 10;
    if (roll <= 0) {
      chosenRarity = r;
      break;
    }
  }
  const candidates = pool.filter((item) => item.rarity === chosenRarity);
  const idx = Math.floor(Math.max(0, Math.min(0.9999999, randomUnit())) * candidates.length);
  return candidates[idx] ?? candidates[0];
}

export const ACHIEVEMENT_XP_REWARD = 45;
export const ACHIEVEMENT_PEARL_REWARD = 25;
export const WHEEL_STREAK_BONUS_INTERVAL = 5;

export const MILESTONE_ACHIEVEMENT_IDS = new Set<AchievementId>([
  'games_10',
  'games_25',
  'five_wins',
  'wins_15',
  'words_100',
  'words_300',
  'krillion_5',
  'streak_10',
  'depth_10k',
  'team_wins_5',
  'quests_10',
]);

export function xpRequiredForNextLevel(level: number): number {
  const safe = Math.max(1, Math.floor(level));
  return Math.round(220 + (safe - 1) * 85);
}

export function computeLevelProgress(totalXp: number): {
  level: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
} {
  let remaining = Math.max(0, Math.floor(Number.isFinite(totalXp) ? totalXp : 0));
  let level = 1;
  while (level < 200) {
    const needed = xpRequiredForNextLevel(level);
    if (remaining < needed) {
      return { level, xpIntoLevel: remaining, xpForNextLevel: needed };
    }
    remaining -= needed;
    level += 1;
  }
  return { level: 200, xpIntoLevel: 0, xpForNextLevel: xpRequiredForNextLevel(200) };
}

export function getUtcDayKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getPreviousUtcDayKey(nowMs = Date.now()): string {
  return getUtcDayKey(nowMs - 86_400_000);
}

export function getUtcWeekKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNr = (target.getUTCDay() + 6) % 7;
  target.setUTCDate(target.getUTCDate() - dayNr + 3);
  const firstThursday = new Date(Date.UTC(target.getUTCFullYear(), 0, 4));
  const diff = target.getTime() - firstThursday.getTime();
  const week = 1 + Math.round(diff / (7 * 86_400_000));
  return `${target.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export function msUntilNextUtcMidnight(nowMs = Date.now()): number {
  const d = new Date(nowMs);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  return Math.max(1000, next - nowMs);
}

export const DAILY_QUEST_POOL: QuestDefinition[] = [
  {
    key: 'd_play_1',
    frequency: 'daily',
    title: 'Aufwärmrunde',
    description: 'Spiele 1 Partie zu Ende.',
    metric: 'games_played',
    target: 1,
    xpReward: 40,
    ticketReward: 0,
  },
  {
    key: 'd_play_2',
    frequency: 'daily',
    title: 'Doppelpack',
    description: 'Beende 2 Partien heute.',
    metric: 'games_played',
    target: 2,
    xpReward: 65,
    ticketReward: 0,
  },
  {
    key: 'd_win_1',
    frequency: 'daily',
    title: 'Tagessieg',
    description: 'Gewinne 1 Partie.',
    metric: 'games_won',
    target: 1,
    xpReward: 70,
    ticketReward: 1,
  },
  {
    key: 'd_words_8',
    frequency: 'daily',
    title: 'Wortfluss',
    description: 'Finde 8 gültige Wörter.',
    metric: 'correct_words',
    target: 8,
    xpReward: 45,
    ticketReward: 0,
  },
  {
    key: 'd_words_15',
    frequency: 'daily',
    title: 'Sprachgewandt',
    description: 'Finde 15 gültige Wörter.',
    metric: 'correct_words',
    target: 15,
    xpReward: 75,
    ticketReward: 1,
  },
  {
    key: 'd_krillion_1',
    frequency: 'daily',
    title: 'Seltener Fang',
    description: 'Lande 1 Krillion-Treffer (90+ Pkt.).',
    metric: 'krillion_hits',
    target: 1,
    xpReward: 85,
    ticketReward: 1,
  },
  {
    key: 'd_joker_2',
    frequency: 'daily',
    title: 'Trickkiste',
    description: 'Setze 2 Joker ein.',
    metric: 'jokers_used',
    target: 2,
    xpReward: 50,
    ticketReward: 0,
  },
  {
    key: 'd_depth_5k',
    frequency: 'daily',
    title: 'Tieftaucher',
    description: 'Erreiche in einer Partie mind. 5.000 m.',
    metric: 'depth_5k',
    target: 1,
    xpReward: 65,
    ticketReward: 0,
  },
  {
    key: 'd_wheel_1',
    frequency: 'daily',
    title: 'Glückspilz',
    description: 'Drehe heute einmal am Glücksrad.',
    metric: 'wheel_spins',
    target: 1,
    xpReward: 35,
    ticketReward: 0,
  },
  {
    key: 'd_team_1',
    frequency: 'daily',
    title: 'Teamgeist',
    description: 'Gewinne 1 Teamrunde.',
    metric: 'team_wins',
    target: 1,
    xpReward: 80,
    ticketReward: 1,
  },
];

export const WEEKLY_QUEST_POOL: QuestDefinition[] = [
  {
    key: 'w_play_6',
    frequency: 'weekly',
    title: 'Stammgast',
    description: 'Beende 6 Partien in dieser Woche.',
    metric: 'games_played',
    target: 6,
    xpReward: 125,
    ticketReward: 1,
  },
  {
    key: 'w_win_3',
    frequency: 'weekly',
    title: 'Wochensieger',
    description: 'Gewinne 3 Partien in dieser Woche.',
    metric: 'games_won',
    target: 3,
    xpReward: 155,
    ticketReward: 1,
  },
  {
    key: 'w_words_45',
    frequency: 'weekly',
    title: 'Lexikon',
    description: 'Liefere 45 gültige Wörter.',
    metric: 'correct_words',
    target: 45,
    xpReward: 140,
    ticketReward: 1,
  },
  {
    key: 'w_krillion_3',
    frequency: 'weekly',
    title: 'Krillion-Jäger',
    description: 'Triff 3 Krillion-Wörter.',
    metric: 'krillion_hits',
    target: 3,
    xpReward: 175,
    ticketReward: 2,
  },
  {
    key: 'w_joker_6',
    frequency: 'weekly',
    title: 'Joker-Meister',
    description: 'Nutze 6 Joker in Partien.',
    metric: 'jokers_used',
    target: 6,
    xpReward: 120,
    ticketReward: 1,
  },
  {
    key: 'w_wheel_4',
    frequency: 'weekly',
    title: 'Drehfreudig',
    description: 'Drehe an 4 Tagen am Glücksrad.',
    metric: 'wheel_spins',
    target: 4,
    xpReward: 130,
    ticketReward: 1,
  },
  {
    key: 'w_scratch_3',
    frequency: 'weekly',
    title: 'Schatzsucher',
    description: 'Rubble 3 Rubbellose frei.',
    metric: 'tickets_scratched',
    target: 3,
    xpReward: 125,
    ticketReward: 1,
  },
];

function deterministicHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pickDeterministicSubset<T extends { key: string }>(
  pool: readonly T[],
  seed: string,
  count: number
): T[] {
  const scored = pool.map((item) => ({
    item,
    rank: deterministicHash(`${seed}:${item.key}`),
  }));
  scored.sort((a, b) => a.rank - b.rank);
  return scored.slice(0, Math.min(count, scored.length)).map((s) => s.item);
}

export function getActiveQuestDefinitions(nowMs = Date.now()): {
  dayKey: string;
  weekKey: string;
  daily: QuestDefinition[];
  weekly: QuestDefinition[];
} {
  const dayKey = getUtcDayKey(nowMs);
  const weekKey = getUtcWeekKey(nowMs);
  return {
    dayKey,
    weekKey,
    daily: pickDeterministicSubset(DAILY_QUEST_POOL, `daily:${dayKey}`, 3),
    weekly: pickDeterministicSubset(WEEKLY_QUEST_POOL, `weekly:${weekKey}`, 2),
  };
}

export const WHEEL_WEDGES: WheelWedgeDefinition[] = [
  {
    id: 'w_xp_30',
    kind: 'xp',
    label: '+30 XP',
    shortLabel: '+30 XP',
    weight: 22,
    color: '#0E2439',
    accent: '#38BDF8',
    xp: 30,
  },
  {
    id: 'w_pearls_20',
    kind: 'pearls',
    label: '+20 Perlen',
    shortLabel: '20 Perlen',
    weight: 20,
    color: '#0C2A30',
    accent: '#2DD4BF',
    pearls: 20,
  },
  {
    id: 'w_xp_55',
    kind: 'xp',
    label: '+55 XP',
    shortLabel: '+55 XP',
    weight: 16,
    color: '#092B2B',
    accent: '#00F5D4',
    xp: 55,
  },
  {
    id: 'w_ticket_1',
    kind: 'tickets',
    label: '1 Rubbellos',
    shortLabel: '1 Los',
    weight: 14,
    color: '#251538',
    accent: '#C084FC',
    tickets: 1,
  },
  {
    id: 'w_pearls_40',
    kind: 'pearls',
    label: '+40 Perlen',
    shortLabel: '40 Perlen',
    weight: 11,
    color: '#102A43',
    accent: '#60A5FA',
    pearls: 40,
  },
  {
    id: 'w_ticket_xp',
    kind: 'ticket_xp',
    label: '1 Los + 35 XP',
    shortLabel: 'Los + XP',
    weight: 8,
    color: '#2B1424',
    accent: '#FF2A85',
    tickets: 1,
    xp: 35,
  },
  {
    id: 'w_star_xp',
    kind: 'star_xp',
    label: '1★ + 45 XP',
    shortLabel: '1★ + XP',
    weight: 7,
    color: '#1A2418',
    accent: '#34D399',
    bonusStars: 1,
    xp: 45,
  },
  {
    id: 'w_special',
    kind: 'special',
    label: 'Spezial-Preis!',
    shortLabel: 'Spezial!',
    weight: 2,
    color: '#3A2306',
    accent: '#FDE047',
  },
];

export function pickWheelWedge(randomUnit: () => number = Math.random): {
  index: number;
  wedge: WheelWedgeDefinition;
} {
  const total = WHEEL_WEDGES.reduce((sum, w) => sum + w.weight, 0);
  let roll = Math.max(0, Math.min(0.9999999, randomUnit())) * total;
  for (let i = 0; i < WHEEL_WEDGES.length; i++) {
    roll -= WHEEL_WEDGES[i].weight;
    if (roll <= 0) return { index: i, wedge: WHEEL_WEDGES[i] };
  }
  return { index: 0, wedge: WHEEL_WEDGES[0] };
}

export const BATTLE_PASS_SEASON_ID = 's1';
export const BATTLE_PASS_SEASON_NAME = 'Tiefsee-Expedition';

export const BATTLE_PASS_TIERS: BattlePassTierDefinition[] = [
  { tier: 1, rewardId: 'icon_gem', label: 'Meereskristall', highlight: true },
  { tier: 2, rewardId: 'frame_coral', label: 'Korallen-Rahmen' },
  { tier: 3, rewardId: 'anim_bubble_bob', label: 'Blasen-Schweben' },
  { tier: 4, rewardId: 'icon_snowflake', label: 'Eiskristall' },
  { tier: 5, rewardId: 'pet_baby_seal', label: 'Baby-Robbe', highlight: true },
  { tier: 6, rewardId: 'frame_frost', label: 'Frost-Rahmen' },
  { tier: 7, rewardId: 'anim_radar_sweep', label: 'Sonar-Welle' },
  { tier: 8, rewardId: 'pet_seahorse', label: 'Seepferdchen' },
  { tier: 9, rewardId: 'frame_gold', label: 'Gold-Rahmen' },
  { tier: 10, rewardId: 'icon_orca_crown', label: 'Kronen-Orca', highlight: true },
  { tier: 11, rewardId: 'anim_frost_orbit', label: 'Frost-Orbit' },
  { tier: 12, rewardId: 'pet_penguin_chick', label: 'Pinguin-Küken' },
  { tier: 13, tickets: 2, label: '2 Rubbellose' },
  { tier: 14, rewardId: 'icon_rocket', label: 'Tauchkapsel' },
  { tier: 15, rewardId: 'anim_aurora_ring', label: 'Aurora-Ring', highlight: true },
  { tier: 16, rewardId: 'frame_abyss', label: 'Abyss-Rahmen' },
  { tier: 17, tickets: 2, label: '2 Rubbellose' },
  { tier: 18, rewardId: 'pet_moon_jelly', label: 'Mondqualle', highlight: true },
  { tier: 19, tickets: 3, label: '3 Rubbellose' },
  { tier: 20, rewardId: 'icon_kraken_king', label: 'Kraken-König', highlight: true },
];

export const BATTLE_PASS_BY_TIER: Record<number, BattlePassTierDefinition> = Object.fromEntries(
  BATTLE_PASS_TIERS.map((t) => [t.tier, t])
);

export const ACHIEVEMENT_CATALOG: AchievementDefinition[] = [
  { id: 'first_match', title: 'Erster Tauchgang', description: 'Spiele deine erste Partie zu Ende.', target: 1, statKey: 'gamesPlayed' },
  { id: 'games_10', title: 'Routinier', description: 'Beende 10 Partien.', target: 10, statKey: 'gamesPlayed' },
  { id: 'games_25', title: 'Tiefsee-Veteran', description: 'Beende 25 Partien.', target: 25, statKey: 'gamesPlayed' },
  { id: 'first_win', title: 'Erster Triumph', description: 'Gewinne deine erste Partie.', target: 1, statKey: 'gamesWon' },
  { id: 'five_wins', title: 'Siegesserie', description: 'Gewinne insgesamt 5 Partien.', target: 5, statKey: 'gamesWon' },
  { id: 'wins_15', title: 'Champion', description: 'Gewinne insgesamt 15 Partien.', target: 15, statKey: 'gamesWon' },
  { id: 'words_25', title: 'Wortsammler', description: 'Finde 25 gültige Wörter.', target: 25, statKey: 'correctWords' },
  { id: 'words_100', title: 'Wortschatz', description: 'Finde 100 gültige Wörter.', target: 100, statKey: 'correctWords' },
  { id: 'words_300', title: 'Enzyklopädie', description: 'Finde 300 gültige Wörter.', target: 300, statKey: 'correctWords' },
  { id: 'krillion_hit', title: 'Krillion-Fund', description: 'Lande deinen ersten Krillion-Treffer.', target: 1, statKey: 'krillionHits' },
  { id: 'krillion_5', title: 'Raritäten-Profi', description: 'Lande 5 Krillion-Treffer.', target: 5, statKey: 'krillionHits' },
  { id: 'streak_5', title: 'Im Flow', description: 'Schaffe 5 richtige Wörter in Folge.', target: 5, statKey: 'bestStreak' },
  { id: 'streak_10', title: 'Unaufhaltsam', description: 'Schaffe 10 richtige Wörter in Folge.', target: 10, statKey: 'bestStreak' },
  { id: 'depth_10k', title: 'Marianengraben', description: 'Erreiche 10.000 m in einer Partie.', target: 10000, statKey: 'bestDepthMeters' },
  { id: 'clutch_save', title: 'In letzter Sekunde', description: 'Antworte mit unter 1,2 s Restzeit.', target: 1, statKey: 'clutchSaves' },
  { id: 'team_win', title: 'Gemeinsam stark', description: 'Gewinne eine Teamrunde.', target: 1, statKey: 'teamWins' },
  { id: 'team_wins_5', title: 'Dream-Team', description: 'Gewinne 5 Teamrunden.', target: 5, statKey: 'teamWins' },
  { id: 'first_friend', title: 'Crew-Mitglied', description: 'Füge deinen ersten Freund hinzu.', target: 1, statKey: 'friendsCount' },
  { id: 'friends_3', title: 'Starke Crew', description: 'Habe 3 Freunde in deiner Liste.', target: 3, statKey: 'friendsCount' },
  { id: 'joker_5', title: 'Taktikfuchs', description: 'Setze 5 Joker ein.', target: 5, statKey: 'jokersUsed' },
  { id: 'wheel_spins_7', title: 'Glückskind', description: 'Drehe 7× am täglichen Glücksrad.', target: 7, statKey: 'wheelSpins' },
  { id: 'quests_10', title: 'Auftrags-Ass', description: 'Schließe 10 Quests ab.', target: 10, statKey: 'questsCompleted' },
];

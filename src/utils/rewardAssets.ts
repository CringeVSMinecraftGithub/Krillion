import petBabySealImg from '../assets/images/pet_baby_seal_1797600121235.jpg';
import petGoldenAxolotlImg from '../assets/images/pet_golden_axolotl_1797600121855.jpg';
import petPenguinChickImg from '../assets/images/pet_penguin_chick_1797600122504.jpg';
import petMoonJellyImg from '../assets/images/pet_moon_jelly_1797600123490.jpg';
import iconOrcaCrownImg from '../assets/images/icon_orca_crown_1797600123926.jpg';
import iconKrakenKingImg from '../assets/images/icon_kraken_king_1797600124665.jpg';
import type { AvatarId, PetId } from '../shared/types.ts';

export const PET_IMAGE_MAP: Partial<Record<PetId, string>> = {
  pet_baby_seal: petBabySealImg,
  pet_golden_axolotl: petGoldenAxolotlImg,
  pet_penguin_chick: petPenguinChickImg,
  pet_moon_jelly: petMoonJellyImg,
};

export const UNLOCKABLE_AVATAR_IMAGE_MAP: Partial<Record<AvatarId, string>> = {
  orca_crown: iconOrcaCrownImg,
  kraken_king: iconKrakenKingImg,
};

export const PET_LABELS: Record<PetId, string> = {
  pet_baby_seal: 'Baby-Robbe',
  pet_sea_otter: 'Seeotter',
  pet_dumbo_octopus: 'Dumbo-Oktopus',
  pet_golden_axolotl: 'Gold-Axolotl',
  pet_penguin_chick: 'Pinguin-Küken',
  pet_pufferfish: 'Kugelfisch',
  pet_seahorse: 'Seepferdchen',
  pet_moon_jelly: 'Mondqualle',
  pet_hermit_crab: 'Einsiedlerkrebs',
  pet_starfish: 'Seestern',
  pet_clownfish: 'Clownfisch',
  pet_turtle_baby: 'Mini-Schildkröte',
};

export type SvgRewardArtId =
  | 'pet_sea_otter'
  | 'pet_dumbo_octopus'
  | 'pet_pufferfish'
  | 'pet_seahorse'
  | 'pet_hermit_crab'
  | 'pet_starfish'
  | 'pet_clownfish'
  | 'pet_turtle_baby'
  | 'narwhal_star'
  | 'manta_ray'
  | 'shark_cyber'
  | 'jelly_king'
  | 'angelfish'
  | 'angler_deep';

const SVG_REWARD_ART_SET = new Set<string>([
  'pet_sea_otter',
  'pet_dumbo_octopus',
  'pet_pufferfish',
  'pet_seahorse',
  'pet_hermit_crab',
  'pet_starfish',
  'pet_clownfish',
  'pet_turtle_baby',
  'narwhal_star',
  'manta_ray',
  'shark_cyber',
  'jelly_king',
  'angelfish',
  'angler_deep',
]);

export function isSvgRewardArtId(id: string | undefined): id is SvgRewardArtId {
  return typeof id === 'string' && SVG_REWARD_ART_SET.has(id);
}

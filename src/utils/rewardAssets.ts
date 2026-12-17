import petBabySealImg from '../assets/images/pet_baby_seal_1797502115017.jpg';
import petSeaOtterImg from '../assets/images/pet_sea_otter_1797502116573.jpg';
import petDumboOctopusImg from '../assets/images/pet_dumbo_octopus_1797502116671.jpg';
import petGoldenAxolotlImg from '../assets/images/pet_golden_axolotl_1797502116211.jpg';
import iconOrcaCrownImg from '../assets/images/icon_orca_crown_1797502116799.jpg';
import iconNarwhalStarImg from '../assets/images/icon_narwhal_star_1797502118651.jpg';
import type { AvatarId, PetId } from '../shared/types.ts';

export const PET_IMAGE_MAP: Record<PetId, string> = {
  pet_baby_seal: petBabySealImg,
  pet_sea_otter: petSeaOtterImg,
  pet_dumbo_octopus: petDumboOctopusImg,
  pet_golden_axolotl: petGoldenAxolotlImg,
};

export const PET_LABELS: Record<PetId, string> = {
  pet_baby_seal: 'Baby-Robbe',
  pet_sea_otter: 'Seeotter',
  pet_dumbo_octopus: 'Dumbo-Oktopus',
  pet_golden_axolotl: 'Gold-Axolotl',
};

export const UNLOCKABLE_AVATAR_IMAGE_MAP: Partial<Record<AvatarId, string>> = {
  orca_crown: iconOrcaCrownImg,
  narwhal_star: iconNarwhalStarImg,
};

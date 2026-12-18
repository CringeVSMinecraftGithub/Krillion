import React, { useEffect, useState } from 'react';
import {
  Anchor,
  Bird,
  Bug,
  Cat,
  Compass,
  Crown,
  Fish,
  Flame,
  Gem,
  Ghost,
  Leaf,
  Moon,
  PawPrint,
  Rabbit,
  Rocket,
  Sailboat,
  Shell,
  Ship,
  Skull,
  Snowflake,
  Sparkles,
  Swords,
  Turtle,
  Waves,
  type LucideIcon,
} from 'lucide-react';
import avatarFishImg from '../assets/images/avatar_fish_256.jpg';
import avatarSealImg from '../assets/images/avatar_seal_256.jpg';
import { safeCustomAvatarUrl } from '../shared/progression.ts';
import type {
  AvatarAnimationId,
  AvatarFrameId,
  AvatarId,
  PetId,
} from '../shared/types.ts';
import { apiUrl } from '../utils/api.ts';
import {
  PET_IMAGE_MAP,
  PET_LABELS,
  UNLOCKABLE_AVATAR_IMAGE_MAP,
  isSvgRewardArtId,
} from '../utils/rewardAssets.ts';
import { RewardSvgBadge } from './RewardArtwork.tsx';

export const AVATAR_IMAGE_MAP: Partial<Record<AvatarId, string>> = {
  real_fish: avatarFishImg,
  seal: avatarSealImg,
  ...UNLOCKABLE_AVATAR_IMAGE_MAP,
};

export const AVATAR_ICON_MAP: Partial<Record<AvatarId, LucideIcon>> = {
  fish: Fish,
  shell: Shell,
  turtle: Turtle,
  anchor: Anchor,
  compass: Compass,
  waves: Waves,
  sparkles: Sparkles,
  flame: Flame,
  ghost: Ghost,
  cat: Cat,
  bird: Bird,
  bug: Bug,
  sailboat: Sailboat,
  paw_print: PawPrint,
  rabbit: Rabbit,
  leaf: Leaf,
  crown: Crown,
  gem: Gem,
  ship: Ship,
  moon: Moon,
  snowflake: Snowflake,
  rocket: Rocket,
  swords: Swords,
  skull: Skull,
};

export const AVATAR_LABELS: Record<AvatarId, string> = {
  fish: 'Fisch',
  real_fish: 'Echter Fisch',
  seal: 'Robbe',
  shell: 'Muschel',
  turtle: 'Schildkröte',
  anchor: 'Anker',
  compass: 'Kompass',
  waves: 'Welle',
  sparkles: 'Funke',
  flame: 'Flamme',
  ghost: 'Geist',
  cat: 'Katze',
  bird: 'Vogel',
  bug: 'Krill',
  sailboat: 'Segelboot',
  paw_print: 'Pfote',
  rabbit: 'Hase',
  leaf: 'Blatt',
  orca_crown: 'Kronen-Orca',
  narwhal_star: 'Sternen-Narwal',
  kraken_king: 'Kraken-König',
  manta_ray: 'Sternen-Manta',
  crown: 'Tiefsee-Krone',
  gem: 'Meereskristall',
  ship: 'Geisterschiff',
  moon: 'Tiefseemond',
  snowflake: 'Eiskristall',
  rocket: 'Tauchkapsel',
  swords: 'Duell-Klingen',
  skull: 'Piraten-Emblem',
  shark_cyber: 'Riff-Hai',
  jelly_king: 'Kaiser-Qualle',
  angelfish: 'Skalar-Gold',
  angler_deep: 'Laternenfisch',
};

interface PlayerAvatarProps {
  name: string;
  color: string;
  avatar?: AvatarId | string;
  customAvatarUrl?: string;
  equippedPet?: PetId;
  avatarAnimation?: AvatarAnimationId;
  avatarFrame?: AvatarFrameId;
  showPet?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  glow?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<
  NonNullable<PlayerAvatarProps['size']>,
  { box: string; radius: string; icon: string; text: string; pet: string }
> = {
  xs: {
    box: 'w-4 h-4',
    radius: 'rounded-md',
    icon: 'w-2.5 h-2.5',
    text: 'text-[9px]',
    pet: '',
  },
  sm: {
    box: 'w-6 h-6',
    radius: 'rounded-lg',
    icon: 'w-3.5 h-3.5',
    text: 'text-[11px]',
    pet: '',
  },
  md: {
    box: 'w-8 h-8',
    radius: 'rounded-xl',
    icon: 'w-4 h-4',
    text: 'text-xs',
    pet: 'w-4 h-4 -bottom-1 -right-1 rounded-full',
  },
  lg: {
    box: 'w-12 h-12 sm:w-14 sm:h-14',
    radius: 'rounded-2xl',
    icon: 'w-5 h-5 sm:w-6 sm:h-6',
    text: 'text-base sm:text-lg',
    pet: 'w-6 h-6 -bottom-1.5 -right-1.5 rounded-full',
  },
};

export const PlayerAvatar: React.FC<PlayerAvatarProps> = ({
  name,
  color,
  avatar,
  customAvatarUrl,
  equippedPet,
  avatarAnimation,
  avatarFrame,
  showPet = false,
  size = 'sm',
  glow = false,
  className = '',
}) => {
  const safeColor = color || '#00F5D4';
  const validatedCustomPath = safeCustomAvatarUrl(customAvatarUrl);
  const resolvedCustomSrc = validatedCustomPath ? apiUrl(validatedCustomPath) : undefined;
  const [customFailed, setCustomFailed] = useState(false);

  useEffect(() => {
    setCustomFailed(false);
  }, [resolvedCustomSrc]);

  const builtinImgSrc =
    avatar && avatar in AVATAR_IMAGE_MAP ? AVATAR_IMAGE_MAP[avatar as AvatarId] : undefined;
  const useCustom = Boolean(resolvedCustomSrc && !customFailed);
  const imgSrc = useCustom ? resolvedCustomSrc : builtinImgSrc;
  const svgAvatarId = !imgSrc && isSvgRewardArtId(avatar) ? avatar : undefined;
  const Icon =
    !imgSrc && !svgAvatarId && avatar && avatar in AVATAR_ICON_MAP
      ? AVATAR_ICON_MAP[avatar as AvatarId]
      : undefined;
  const hasFullArt = Boolean(imgSrc || svgAvatarId);
  const dims = SIZE_CLASSES[size];

  const outerAnimMap: Partial<Record<AvatarAnimationId, string>> = {
    glow_pulse: 'avatar-anim-glow_pulse',
    aurora_ring: 'avatar-anim-aurora_ring',
    bubble_bob: 'avatar-anim-bubble_bob',
    coral_pulse: 'avatar-anim-coral_pulse',
    radar_sweep: 'avatar-anim-radar_sweep',
    frost_orbit: 'avatar-anim-frost_orbit',
    supernova_halo: 'avatar-anim-supernova_halo',
    ember_pulse: 'avatar-anim-ember_pulse',
    void_orbit: 'avatar-anim-void_orbit',
  };
  const outerAnimClass = (avatarAnimation && outerAnimMap[avatarAnimation]) || '';

  const innerAnimClass =
    avatarAnimation === 'gold_shimmer'
      ? 'avatar-anim-gold_shimmer-inner'
      : avatarAnimation === 'ice_shimmer'
        ? 'avatar-anim-ice_shimmer-inner'
        : avatarAnimation === 'prism_wave'
          ? 'avatar-anim-prism_wave-inner'
          : '';

  const frameMap: Partial<Record<AvatarFrameId, string>> = {
    frame_gold: 'avatar-frame-gold',
    frame_prism: 'avatar-frame-prism',
    frame_coral: 'avatar-frame-coral',
    frame_emerald: 'avatar-frame-emerald',
    frame_frost: 'avatar-frame-frost',
    frame_abyss: 'avatar-frame-abyss',
    frame_imperial: 'avatar-frame-imperial',
    frame_lava: 'avatar-frame-lava',
    frame_pearl: 'avatar-frame-pearl',
    frame_nebula: 'avatar-frame-nebula',
  };
  const frameClass = (avatarFrame && frameMap[avatarFrame]) || '';

  const petImgSrc = equippedPet ? PET_IMAGE_MAP[equippedPet] : undefined;
  const petSvgId = equippedPet && !petImgSrc && isSvgRewardArtId(equippedPet) ? equippedPet : undefined;
  const canRenderPet = Boolean(showPet && equippedPet && dims.pet && (petImgSrc || petSvgId));

  return (
    <span
      className={`relative inline-flex shrink-0 ${dims.radius} ${outerAnimClass} ${className}`}
    >
      <span
        aria-hidden="true"
        className={`relative z-[1] inline-flex items-center justify-center shrink-0 overflow-hidden border font-display font-extrabold text-slate-950 ${dims.box} ${dims.radius} ${frameClass} ${innerAnimClass}`}
        style={{
          backgroundColor: hasFullArt ? '#050B18' : `${safeColor}24`,
          borderColor: frameClass ? undefined : hasFullArt ? `${safeColor}cc` : `${safeColor}99`,
          color: safeColor,
          boxShadow: !frameClass && glow ? `0 0 16px -2px ${safeColor}99` : undefined,
        }}
      >
        {imgSrc ? (
          <img
            src={imgSrc}
            alt=""
            draggable={false}
            referrerPolicy="no-referrer"
            onError={useCustom ? () => setCustomFailed(true) : undefined}
            className="w-full h-full object-cover select-none"
          />
        ) : svgAvatarId ? (
          <RewardSvgBadge id={svgAvatarId} className="w-full h-full select-none" />
        ) : Icon ? (
          <Icon className={dims.icon} strokeWidth={2.25} />
        ) : (
          <span className={dims.text}>{(name || '?').slice(0, 1).toUpperCase()}</span>
        )}
      </span>
      {canRenderPet && equippedPet && (
        <span
          title={`Begleiter: ${PET_LABELS[equippedPet]}`}
          className={`absolute z-[2] overflow-hidden border border-slate-950 ring-1 ring-[#00F5D4]/70 bg-[#050B18] shadow-md animate-pet-bob ${dims.pet}`}
        >
          {petImgSrc ? (
            <img
              src={petImgSrc}
              alt={PET_LABELS[equippedPet]}
              draggable={false}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover select-none"
            />
          ) : petSvgId ? (
            <RewardSvgBadge id={petSvgId} className="w-full h-full select-none" />
          ) : null}
        </span>
      )}
    </span>
  );
};

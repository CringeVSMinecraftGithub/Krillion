import React from 'react';
import {
  Anchor,
  Bird,
  Bug,
  Cat,
  Compass,
  Fish,
  Flame,
  Ghost,
  Shell,
  Sparkles,
  Turtle,
  Waves,
  type LucideIcon,
} from 'lucide-react';
import type { AvatarId } from '../shared/types.ts';

export const AVATAR_ICON_MAP: Record<AvatarId, LucideIcon> = {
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
};

export const AVATAR_LABELS: Record<AvatarId, string> = {
  fish: 'Fisch',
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
};

interface PlayerAvatarProps {
  name: string;
  color: string;
  avatar?: AvatarId | string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  glow?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<PlayerAvatarProps['size']>, { box: string; icon: string; text: string }> = {
  xs: { box: 'w-4 h-4 rounded-md', icon: 'w-2.5 h-2.5', text: 'text-[9px]' },
  sm: { box: 'w-6 h-6 rounded-lg', icon: 'w-3.5 h-3.5', text: 'text-[11px]' },
  md: { box: 'w-8 h-8 rounded-xl', icon: 'w-4 h-4', text: 'text-xs' },
  lg: { box: 'w-11 h-11 sm:w-12 sm:h-12 rounded-2xl', icon: 'w-5 h-5 sm:w-6 sm:h-6', text: 'text-base sm:text-lg' },
};

export const PlayerAvatar: React.FC<PlayerAvatarProps> = ({
  name,
  color,
  avatar,
  size = 'sm',
  glow = false,
  className = '',
}) => {
  const safeColor = color || '#00F5D4';
  const Icon = avatar && avatar in AVATAR_ICON_MAP ? AVATAR_ICON_MAP[avatar as AvatarId] : null;
  const dims = SIZE_CLASSES[size];

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center shrink-0 border font-display font-extrabold text-slate-950 ${dims.box} ${className}`}
      style={{
        backgroundColor: `${safeColor}24`,
        borderColor: `${safeColor}99`,
        color: safeColor,
        boxShadow: glow ? `0 0 14px -2px ${safeColor}88` : undefined,
      }}
    >
      {Icon ? (
        <Icon className={dims.icon} strokeWidth={2.25} />
      ) : (
        <span className={dims.text}>{(name || '?').slice(0, 1).toUpperCase()}</span>
      )}
    </span>
  );
};

import React from 'react';
import type { SvgRewardArtId } from '../utils/rewardAssets.ts';

interface RewardSvgBadgeProps {
  id: SvgRewardArtId;
  className?: string;
}

export const RewardSvgBadge: React.FC<RewardSvgBadgeProps> = ({
  id,
  className = 'w-full h-full',
}) => {
  switch (id) {
    case 'pet_sea_otter':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <rect width="64" height="64" fill="#070B18" />
          <circle cx="32" cy="34" r="21" fill="#8B5A3C" />
          <circle cx="17" cy="21" r="6" fill="#70452C" />
          <circle cx="47" cy="21" r="6" fill="#70452C" />
          <circle cx="17" cy="21" r="3" fill="#C69C72" />
          <circle cx="47" cy="21" r="3" fill="#C69C72" />
          <ellipse cx="32" cy="37" rx="15" ry="12" fill="#E6C9A8" />
          <circle cx="24" cy="32" r="2.8" fill="#18121E" />
          <circle cx="40" cy="32" r="2.8" fill="#18121E" />
          <circle cx="25" cy="31" r="1" fill="#FFFFFF" />
          <circle cx="41" cy="31" r="1" fill="#FFFFFF" />
          <ellipse cx="32" cy="37" rx="4.5" ry="3.2" fill="#3B2314" />
          <path d="M27 42 Q32 46 37 42" stroke="#3B2314" strokeWidth="2" fill="none" strokeLinecap="round" />
          <path d="M18 37 L24 38 M46 37 L40 38 M19 41 L24 41 M45 41 L40 41" stroke="#70452C" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );
    case 'pet_dumbo_octopus':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <rect width="64" height="64" fill="#070B18" />
          <ellipse cx="14" cy="26" rx="8" ry="5" transform="rotate(-24 14 26)" fill="#F472B6" />
          <ellipse cx="50" cy="26" rx="8" ry="5" transform="rotate(24 50 26)" fill="#F472B6" />
          <path d="M16 36 C16 17 48 17 48 36 C48 45 44 49 40 49 C36 49 35 45 32 45 C29 45 28 49 24 49 C20 49 16 45 16 36 Z" fill="#F9A8D4" />
          <ellipse cx="26" cy="24" rx="4" ry="2.2" fill="#FCE7F3" opacity="0.8" />
          <circle cx="25" cy="34" r="3" fill="#1F122B" />
          <circle cx="39" cy="34" r="3" fill="#1F122B" />
          <circle cx="26" cy="33" r="1.1" fill="#FFFFFF" />
          <circle cx="40" cy="33" r="1.1" fill="#FFFFFF" />
          <path d="M29 39 Q32 42 35 39" stroke="#9D174D" strokeWidth="2" fill="none" strokeLinecap="round" />
          <circle cx="21" cy="38" r="2.2" fill="#FB7185" opacity="0.55" />
          <circle cx="43" cy="38" r="2.2" fill="#FB7185" opacity="0.55" />
        </svg>
      );
    case 'pet_pufferfish':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <rect width="64" height="64" fill="#070B18" />
          <g stroke="#FBBF24" strokeWidth="2.8" strokeLinecap="round">
            <line x1="32" y1="8" x2="32" y2="14" />
            <line x1="32" y1="50" x2="32" y2="56" />
            <line x1="8" y1="32" x2="14" y2="32" />
            <line x1="50" y1="32" x2="56" y2="32" />
            <line x1="15" y1="15" x2="19" y2="19" />
            <line x1="49" y1="15" x2="45" y2="19" />
            <line x1="15" y1="49" x2="19" y2="45" />
            <line x1="49" y1="49" x2="45" y2="45" />
          </g>
          <circle cx="32" cy="32" r="18" fill="#FDE047" />
          <path d="M16 35 Q32 46 48 35 A18 18 0 0 1 16 35 Z" fill="#FEF9C3" />
          <circle cx="24" cy="29" r="3.4" fill="#0F172A" />
          <circle cx="40" cy="29" r="3.4" fill="#0F172A" />
          <circle cx="25.2" cy="27.8" r="1.2" fill="#FFFFFF" />
          <circle cx="41.2" cy="27.8" r="1.2" fill="#FFFFFF" />
          <circle cx="32" cy="36" r="2.6" fill="#F97316" />
        </svg>
      );
    case 'pet_seahorse':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <rect width="64" height="64" fill="#070B18" />
          <path d="M36 12 C24 12 20 22 25 29 C30 36 22 44 26 51 C29 56 37 55 37 49 C37 45 33 45 33 48" stroke="#34D399" strokeWidth="10" fill="none" strokeLinecap="round" />
          <path d="M36 12 C24 12 20 22 25 29 C30 36 22 44 26 51" stroke="#6EE7B7" strokeWidth="3.5" fill="none" strokeLinecap="round" />
          <path d="M38 17 L49 20 L48 24 L37 22 Z" fill="#34D399" />
          <path d="M21 26 L15 24 L17 31 L22 30 Z" fill="#00F5D4" />
          <circle cx="34" cy="18" r="2.6" fill="#064E3B" />
          <circle cx="34.8" cy="17.2" r="0.9" fill="#FFFFFF" />
          <circle cx="32" cy="8" r="2" fill="#A7F3D0" />
          <circle cx="27" cy="10" r="1.8" fill="#A7F3D0" />
        </svg>
      );
    case 'narwhal_star':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <rect width="64" height="64" fill="#070B18" />
          <circle cx="14" cy="14" r="1.5" fill="#FDE047" />
          <circle cx="52" cy="16" r="1.8" fill="#38BDF8" />
          <circle cx="50" cy="48" r="1.4" fill="#A78BFA" />
          <polygon points="32,4 28,22 36,22" fill="#FACC15" />
          <line x1="29.5" y1="16" x2="34.5" y2="14" stroke="#B45309" strokeWidth="1.2" />
          <line x1="30.5" y1="11" x2="33.5" y2="9.5" stroke="#B45309" strokeWidth="1.2" />
          <ellipse cx="32" cy="39" rx="20" ry="15" fill="#38BDF8" />
          <ellipse cx="32" cy="45" rx="14" ry="8" fill="#E0F2FE" />
          <circle cx="24" cy="36" r="2.8" fill="#0C4A6E" />
          <circle cx="40" cy="36" r="2.8" fill="#0C4A6E" />
          <circle cx="25" cy="35" r="1" fill="#FFFFFF" />
          <circle cx="41" cy="35" r="1" fill="#FFFFFF" />
          <path d="M29 41 Q32 44 35 41" stroke="#0C4A6E" strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
      );
    case 'manta_ray':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <rect width="64" height="64" fill="#070B18" />
          <path d="M32 14 L58 34 L40 42 L32 58 L30 42 L6 34 Z" fill="#6366F1" />
          <path d="M32 18 L52 34 L38 39 L32 47 L26 39 L12 34 Z" fill="#312E81" />
          <path d="M22 22 L28 16 L29 23 Z M42 22 L36 16 L35 23 Z" fill="#00F5D4" />
          <circle cx="24" cy="32" r="1.8" fill="#00F5D4" />
          <circle cx="40" cy="32" r="1.8" fill="#00F5D4" />
          <circle cx="32" cy="28" r="1.6" fill="#FDE047" />
          <circle cx="28" cy="36" r="1.3" fill="#E0E7FF" />
          <circle cx="36" cy="36" r="1.3" fill="#E0E7FF" />
        </svg>
      );
    case 'pet_hermit_crab':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <rect width="64" height="64" fill="#070B18" />
          <path d="M18 36 C18 18 46 16 48 34 C49 42 40 44 32 44 C24 44 18 42 18 36 Z" fill="#D97706" />
          <path d="M23 33 C25 22 41 21 43 32" stroke="#FCD34D" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          <path d="M27 28 C29 24 36 24 38 28" stroke="#92400E" strokeWidth="2" fill="none" strokeLinecap="round" />
          <ellipse cx="32" cy="43" rx="13" ry="8" fill="#FB7185" />
          <circle cx="20" cy="45" r="4.2" fill="#F43F5E" />
          <circle cx="44" cy="45" r="4.2" fill="#F43F5E" />
          <line x1="27" y1="38" x2="25" y2="33" stroke="#FB7185" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="37" y1="38" x2="39" y2="33" stroke="#FB7185" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="25" cy="32" r="2.6" fill="#0F172A" />
          <circle cx="39" cy="32" r="2.6" fill="#0F172A" />
          <circle cx="25.8" cy="31.2" r="0.9" fill="#FFFFFF" />
          <circle cx="39.8" cy="31.2" r="0.9" fill="#FFFFFF" />
        </svg>
      );
    case 'pet_starfish':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <rect width="64" height="64" fill="#070B18" />
          <polygon
            points="32,8 39,24 56,26 43,38 46,55 32,46 18,55 21,38 8,26 25,24"
            fill="#FB7185"
            stroke="#FDA4AF"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <circle cx="32" cy="18" r="1.4" fill="#FFE4E6" />
          <circle cx="46" cy="29" r="1.4" fill="#FFE4E6" />
          <circle cx="18" cy="29" r="1.4" fill="#FFE4E6" />
          <circle cx="27" cy="32" r="2.6" fill="#1E1B4B" />
          <circle cx="37" cy="32" r="2.6" fill="#1E1B4B" />
          <circle cx="27.8" cy="31.2" r="0.9" fill="#FFFFFF" />
          <circle cx="37.8" cy="31.2" r="0.9" fill="#FFFFFF" />
          <path d="M29 38 Q32 41 35 38" stroke="#881337" strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
      );
    case 'pet_clownfish':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <rect width="64" height="64" fill="#070B18" />
          <polygon points="16,32 7,21 7,43" fill="#F97316" />
          <ellipse cx="35" cy="32" rx="20" ry="14" fill="#F97316" />
          <path d="M26 20 Q29 32 26 44" stroke="#FFFFFF" strokeWidth="5.5" fill="none" />
          <path d="M40 19 Q43 32 40 45" stroke="#FFFFFF" strokeWidth="5" fill="none" />
          <path d="M26 20 Q29 32 26 44" stroke="#0F172A" strokeWidth="1" fill="none" opacity="0.45" />
          <path d="M40 19 Q43 32 40 45" stroke="#0F172A" strokeWidth="1" fill="none" opacity="0.45" />
          <circle cx="48" cy="29" r="3" fill="#0F172A" />
          <circle cx="48.9" cy="28.1" r="1" fill="#FFFFFF" />
          <path d="M51 35 Q53 36 54 34" stroke="#7C2D12" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </svg>
      );
    case 'pet_turtle_baby':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <rect width="64" height="64" fill="#070B18" />
          <ellipse cx="18" cy="27" rx="8" ry="4.5" transform="rotate(-32 18 27)" fill="#4ADE80" />
          <ellipse cx="46" cy="27" rx="8" ry="4.5" transform="rotate(32 46 27)" fill="#4ADE80" />
          <ellipse cx="21" cy="46" rx="6" ry="3.5" transform="rotate(28 21 46)" fill="#4ADE80" />
          <ellipse cx="43" cy="46" rx="6" ry="3.5" transform="rotate(-28 43 46)" fill="#4ADE80" />
          <circle cx="32" cy="18" r="8" fill="#86EFAC" />
          <circle cx="29" cy="16.5" r="1.8" fill="#052E16" />
          <circle cx="35" cy="16.5" r="1.8" fill="#052E16" />
          <ellipse cx="32" cy="36" rx="15" ry="17" fill="#15803D" />
          <polygon points="32,24 41,31 38,43 26,43 23,31" fill="#22C55E" stroke="#14532D" strokeWidth="1.6" />
        </svg>
      );
    case 'shark_cyber':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <rect width="64" height="64" fill="#070B18" />
          <polygon points="32,9 24,25 40,25" fill="#64748B" />
          <ellipse cx="32" cy="37" rx="21" ry="16" fill="#475569" />
          <ellipse cx="32" cy="44" rx="15" ry="9" fill="#CBD5E1" />
          <rect x="17" y="30" width="30" height="6" rx="3" fill="#0F172A" />
          <rect x="20" y="31.5" width="24" height="3" rx="1.5" fill="#00F5D4" />
          <path d="M23 44 L26 48 L29 44 L32 48 L35 44 L38 48 L41 44" stroke="#0F172A" strokeWidth="1.8" fill="#FFFFFF" strokeLinejoin="round" />
        </svg>
      );
    case 'jelly_king':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <rect width="64" height="64" fill="#070B18" />
          <polygon points="22,19 25,11 32,16 39,11 42,19" fill="#FACC15" />
          <path d="M14 36 C14 19 50 19 50 36 Z" fill="#A855F7" />
          <ellipse cx="26" cy="27" rx="5" ry="2.5" fill="#E9D5FF" opacity="0.65" />
          <path d="M20 36 Q18 46 22 54 M28 36 Q26 47 29 55 M36 36 Q38 47 35 55 M44 36 Q46 46 42 54" stroke="#E879F9" strokeWidth="3" fill="none" strokeLinecap="round" />
          <circle cx="26" cy="31" r="2.2" fill="#FFFFFF" />
          <circle cx="38" cy="31" r="2.2" fill="#FFFFFF" />
        </svg>
      );
    case 'angelfish':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <rect width="64" height="64" fill="#070B18" />
          <polygon points="34,6 18,32 34,58 54,32" fill="#FACC15" />
          <polygon points="18,32 8,23 12,32 8,41" fill="#38BDF8" />
          <polygon points="29,14 35,14 35,50 29,50" fill="#1E293B" />
          <polygon points="40,18 44,21 44,43 40,46" fill="#1E293B" />
          <circle cx="46" cy="30" r="2.5" fill="#0F172A" />
          <circle cx="46.8" cy="29.2" r="0.9" fill="#FFFFFF" />
        </svg>
      );
    case 'angler_deep':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <rect width="64" height="64" fill="#070B18" />
          <path d="M30 22 C28 10 46 8 48 18" stroke="#64748B" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <circle cx="48" cy="19" r="5" fill="#FDE047" opacity="0.28" />
          <circle cx="48" cy="19" r="2.8" fill="#FEF08A" />
          <ellipse cx="30" cy="38" rx="19" ry="16" fill="#1E3A5F" />
          <circle cx="38" cy="31" r="3.4" fill="#38BDF8" />
          <circle cx="38.8" cy="30.5" r="1.4" fill="#0F172A" />
          <path d="M22 44 Q35 40 47 45" stroke="#0B1224" strokeWidth="5" fill="none" strokeLinecap="round" />
          <path d="M26 44 L28 40 L30 44 M34 43 L36 39 L38 43 M41 44 L43 40 L45 44" stroke="#E2E8F0" strokeWidth="1.6" fill="none" strokeLinejoin="round" />
        </svg>
      );
  }
};

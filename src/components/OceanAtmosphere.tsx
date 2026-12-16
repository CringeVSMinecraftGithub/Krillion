import React from 'react';

interface OceanAtmosphereProps {
  depthMeters: number;
  targetDepthMeters: number;
}

const ZONE_GRADIENTS = [
  // 0: Surface (crisp cyan sunlit top)
  'radial-gradient(ellipse 80% 50% at 50% 0%, rgba(0, 245, 212, 0.14), transparent 72%), radial-gradient(ellipse 55% 45% at 85% 90%, rgba(56, 189, 248, 0.08), transparent 70%)',
  // 1: Twilight (cool azure & teal)
  'radial-gradient(ellipse 75% 50% at 30% 10%, rgba(56, 189, 248, 0.15), transparent 72%), radial-gradient(ellipse 60% 45% at 80% 80%, rgba(0, 245, 212, 0.09), transparent 70%)',
  // 2: Midnight (deep indigo & bioluminescent violet)
  'radial-gradient(ellipse 75% 50% at 65% 15%, rgba(99, 102, 241, 0.16), transparent 72%), radial-gradient(ellipse 55% 45% at 20% 85%, rgba(167, 139, 250, 0.1), transparent 70%)',
  // 3: Abyssal (violet & electric magenta)
  'radial-gradient(ellipse 75% 55% at 45% 20%, rgba(167, 139, 250, 0.15), transparent 72%), radial-gradient(ellipse 60% 50% at 82% 82%, rgba(255, 42, 133, 0.12), transparent 70%)',
  // 4: Hadal (trench magenta & amber spark)
  'radial-gradient(ellipse 80% 55% at 50% 15%, rgba(255, 42, 133, 0.16), transparent 72%), radial-gradient(ellipse 60% 45% at 20% 80%, rgba(255, 183, 3, 0.1), transparent 70%)',
];

const MOTES = [
  { left: '8%', top: '18%', size: 3, delay: '0s', duration: '15s', color: '#00F5D4' },
  { left: '19%', top: '64%', size: 4, delay: '-4s', duration: '19s', color: '#38BDF8' },
  { left: '28%', top: '34%', size: 2.5, delay: '-8s', duration: '14s', color: '#00F5D4' },
  { left: '41%', top: '78%', size: 3.5, delay: '-2s', duration: '21s', color: '#A78BFA' },
  { left: '53%', top: '24%', size: 3, delay: '-11s', duration: '17s', color: '#38BDF8' },
  { left: '66%', top: '58%', size: 4, delay: '-6s', duration: '20s', color: '#00F5D4' },
  { left: '74%', top: '20%', size: 2.5, delay: '-9s', duration: '16s', color: '#FF2A85' },
  { left: '84%', top: '70%', size: 3.5, delay: '-3s', duration: '18s', color: '#38BDF8' },
  { left: '91%', top: '38%', size: 3, delay: '-13s', duration: '22s', color: '#00F5D4' },
  { left: '14%', top: '86%', size: 2.5, delay: '-7s', duration: '16s', color: '#A78BFA' },
  { left: '35%', top: '12%', size: 3, delay: '-5s', duration: '19s', color: '#38BDF8' },
  { left: '59%', top: '84%', size: 3, delay: '-10s', duration: '18s', color: '#FF2A85' },
  { left: '79%', top: '44%', size: 2.5, delay: '-1s', duration: '15s', color: '#00F5D4' },
  { left: '47%', top: '48%', size: 2.5, delay: '-12s', duration: '23s', color: '#A78BFA' },
];

export const OceanAtmosphere: React.FC<OceanAtmosphereProps> = ({
  depthMeters,
  targetDepthMeters,
}) => {
  const denom = targetDepthMeters > 0 ? targetDepthMeters : 12000;
  const ratio = Math.min(1, Math.max(0, depthMeters / denom));
  const zoneIndex =
    ratio >= 0.85 ? 4 : ratio >= 0.62 ? 3 : ratio >= 0.38 ? 2 : ratio >= 0.16 ? 1 : 0;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 -z-10 pointer-events-none overflow-hidden bg-[#050814]"
    >
      {ZONE_GRADIENTS.map((gradient, idx) => (
        <div
          key={idx}
          className="absolute inset-0 transition-opacity duration-1000 ease-out motion-reduce:transition-none"
          style={{
            backgroundImage: gradient,
            opacity: idx === zoneIndex ? 1 : 0,
          }}
        />
      ))}

      <div className="absolute inset-0 motion-reduce:hidden">
        {MOTES.map((mote, idx) => (
          <span
            key={idx}
            className="absolute rounded-full animate-ocean-mote"
            style={{
              left: mote.left,
              top: mote.top,
              width: `${mote.size}px`,
              height: `${mote.size}px`,
              backgroundColor: mote.color,
              boxShadow: `0 0 ${mote.size * 3}px ${mote.color}`,
              animationDelay: mote.delay,
              animationDuration: mote.duration,
            }}
          />
        ))}
      </div>
    </div>
  );
};

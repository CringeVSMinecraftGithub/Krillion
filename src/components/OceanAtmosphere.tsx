import React from 'react';

interface OceanAtmosphereProps {
  depthMeters: number;
  targetDepthMeters: number;
}

const ZONE_GRADIENTS = [
  // 0: Surface (calm cyan tint)
  'radial-gradient(ellipse 80% 48% at 50% 0%, rgba(0, 245, 212, 0.065), transparent 72%)',
  // 1: Twilight (subtle azure)
  'radial-gradient(ellipse 75% 48% at 35% 8%, rgba(56, 189, 248, 0.07), transparent 72%)',
  // 2: Midnight (subtle indigo)
  'radial-gradient(ellipse 75% 48% at 62% 10%, rgba(99, 102, 241, 0.075), transparent 72%)',
  // 3: Abyssal (subtle violet)
  'radial-gradient(ellipse 75% 50% at 48% 12%, rgba(167, 139, 250, 0.07), transparent 72%)',
  // 4: Hadal (subtle deep rose)
  'radial-gradient(ellipse 78% 50% at 50% 10%, rgba(255, 42, 133, 0.065), transparent 72%)',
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
      className="fixed inset-0 -z-10 pointer-events-none overflow-hidden bg-[#060A16]"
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
    </div>
  );
};

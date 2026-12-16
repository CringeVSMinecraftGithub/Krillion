import React, { useEffect, useState } from 'react';

interface ConfettiBurstProps {
  triggerKey: number | string | null;
  variant?: 'krillion' | 'victory';
}

interface Particle {
  id: number;
  leftPct: number;
  tx: number;
  ty: number;
  rot: number;
  delayMs: number;
  durationMs: number;
  width: number;
  height: number;
  color: string;
}

const KRILLION_COLORS = ['#FFB703', '#FACC15', '#00F5D4', '#38BDF8', '#FDE68A'];
const VICTORY_COLORS = ['#00F5D4', '#FF2A85', '#FFB703', '#38BDF8', '#A78BFA', '#34D399'];

function buildParticles(count: number, variant: 'krillion' | 'victory'): Particle[] {
  const palette = variant === 'victory' ? VICTORY_COLORS : KRILLION_COLORS;
  const list: Particle[] = [];
  for (let i = 0; i < count; i++) {
    const seed = Math.sin(i * 127.1 + (variant === 'victory' ? 31.7 : 7.3)) * 43758.5453;
    const rand1 = seed - Math.floor(seed);
    const seed2 = Math.sin(i * 269.5 + 18.9) * 43758.5453;
    const rand2 = seed2 - Math.floor(seed2);
    const seed3 = Math.sin(i * 419.2 + 52.1) * 43758.5453;
    const rand3 = seed3 - Math.floor(seed3);

    const spread = variant === 'victory' ? 280 : 190;
    list.push({
      id: i,
      leftPct: variant === 'victory' ? 12 + rand1 * 76 : 30 + rand1 * 40,
      tx: Math.round((rand2 - 0.5) * spread),
      ty: Math.round(variant === 'victory' ? 260 + rand3 * 220 : 180 + rand3 * 160),
      rot: Math.round((rand1 - 0.5) * 680),
      delayMs: Math.round(rand2 * (variant === 'victory' ? 420 : 180)),
      durationMs: Math.round(1350 + rand3 * 750),
      width: rand1 > 0.5 ? 8 : 6,
      height: rand2 > 0.45 ? 5 : 10,
      color: palette[i % palette.length],
    });
  }
  return list;
}

export const ConfettiBurst: React.FC<ConfettiBurstProps> = ({
  triggerKey,
  variant = 'krillion',
}) => {
  const [burstId, setBurstId] = useState<number>(0);
  const [particles, setParticles] = useState<Particle[]>([]);

  useEffect(() => {
    if (triggerKey === null || triggerKey === 0 || triggerKey === '') return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const count = variant === 'victory' ? 38 : 26;
    setParticles(buildParticles(count, variant));
    setBurstId((n) => n + 1);
    const timer = window.setTimeout(() => {
      setParticles([]);
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [triggerKey, variant]);

  if (particles.length === 0) return null;

  return (
    <div
      key={burstId}
      aria-hidden="true"
      className="fixed inset-x-0 top-0 h-screen pointer-events-none overflow-hidden z-50 motion-reduce:hidden"
    >
      {particles.map((p) => (
        <span
          key={p.id}
          className="absolute top-[12%] rounded-[2px] animate-confetti-fall"
          style={
            {
              left: `${p.leftPct}%`,
              width: `${p.width}px`,
              height: `${p.height}px`,
              backgroundColor: p.color,
              animationDelay: `${p.delayMs}ms`,
              animationDuration: `${p.durationMs}ms`,
              '--cf-tx': `${p.tx}px`,
              '--cf-ty': `${p.ty}px`,
              '--cf-rot': `${p.rot}deg`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
};

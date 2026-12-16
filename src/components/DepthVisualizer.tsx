import React from 'react';
import { Crown, Waves } from 'lucide-react';
import type { PlayerInfo } from '../shared/types.ts';

interface DepthVisualizerProps {
  players: PlayerInfo[];
  myPlayerId: string;
  totalRounds: number;
  targetDepthMeters?: number;
}

const OCEAN_ZONES = [
  { meters: 0, label: 'Oberfläche' },
  { meters: 1000, label: 'Dämmerung' },
  { meters: 2500, label: 'Mitternachtszone' },
  { meters: 4500, label: 'Abyssal' },
  { meters: 7000, label: 'Hadalgraben' },
];

export const DepthVisualizer: React.FC<DepthVisualizerProps> = ({
  players,
  myPlayerId,
  totalRounds,
  targetDepthMeters,
}) => {
  const hasGoal = typeof targetDepthMeters === 'number' && targetDepthMeters > 0;
  const maxScaleMeters = hasGoal ? targetDepthMeters : Math.max(1000, totalRounds * 1000);
  const sorted = [...players].sort((a, b) => b.depthMeters - a.depthMeters);
  const topDepth = sorted[0]?.depthMeters ?? 0;

  return (
    <div className="bg-[#0E182A] border border-slate-800/80 rounded-xl p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Waves className="w-4 h-4 text-teal-400 shrink-0" />
          <h3 className="text-sm font-semibold text-slate-100">Tiefsee-Tauchprofil</h3>
        </div>
        <span
          className={`text-xs font-mono tabular-nums ${
            hasGoal ? 'text-amber-300 font-semibold' : 'text-slate-400'
          }`}
        >
          {hasGoal ? 'Ziel: ' : 'Max. '}
          {maxScaleMeters.toLocaleString('de-DE')} m
        </span>
      </div>

      {/* Horizontal oceanic depth track */}
      <div className="relative h-28 rounded-lg overflow-hidden border border-slate-800 bg-gradient-to-b from-[#0C223B] via-[#091629] to-[#050A14] px-3 py-2">
        {hasGoal && (
          <div
            aria-hidden="true"
            className="absolute right-3 inset-y-0 border-r-2 border-dashed border-amber-400/55 pointer-events-none z-0"
          />
        )}
        {/* Depth grid markers */}
        <div className="absolute inset-x-0 top-0 bottom-0 flex justify-between px-3 pointer-events-none">
          {OCEAN_ZONES.map((zone, idx) => {
            const pct = Math.min(100, (idx / (OCEAN_ZONES.length - 1)) * 100);
            const meterMark = Math.round((maxScaleMeters * pct) / 100);
            return (
              <div
                key={zone.label}
                className="flex flex-col justify-between items-center h-full border-l border-slate-700/35 first:border-l-0 pl-1"
              >
                <span className="text-[10px] font-mono tabular-nums text-slate-500">
                  {meterMark.toLocaleString('de-DE')} m
                </span>
                <span className="text-[10px] text-slate-500/80 hidden sm:inline">
                  {zone.label}
                </span>
              </div>
            );
          })}
        </div>

        {/* Player krill divers positioned along horizontal depth */}
        <div className="relative h-full w-full flex flex-col justify-center gap-1.5 z-10">
          {sorted.slice(0, 6).map((p) => {
            const pct = Math.min(94, Math.max(2, (p.depthMeters / maxScaleMeters) * 92));
            const isLeader = topDepth > 0 && p.depthMeters === topDepth;
            const isMe = p.id === myPlayerId;

            return (
              <div key={p.id} className="relative h-4 flex items-center">
                <div
                  className="absolute flex items-center gap-1.5 transition-transform duration-300 ease-out"
                  style={{ left: `${pct}%`, transform: 'translateX(-10%)' }}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 ring-2 ring-slate-950"
                    style={{ backgroundColor: p.color }}
                  />
                  <span
                    className={`text-[11px] font-medium whitespace-nowrap ${
                      isMe ? 'text-teal-300 font-semibold' : 'text-slate-200'
                    }`}
                  >
                    {p.name}
                  </span>
                  {isLeader && <Crown className="w-3 h-3 text-amber-400 shrink-0" />}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {sorted.length > 6 && (
        <p className="text-xs text-slate-400">
          Alle {sorted.length} Taucher werden in der Rangliste nebenan angezeigt.
        </p>
      )}
    </div>
  );
};

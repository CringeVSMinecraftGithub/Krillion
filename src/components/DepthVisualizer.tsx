import React from 'react';
import { Crown, Waves } from 'lucide-react';
import type { PlayerInfo } from '../shared/types.ts';
import { PlayerAvatar } from './PlayerAvatar.tsx';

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
  const visible = sorted.slice(0, 6);
  const topDepth = sorted[0]?.depthMeters ?? 0;

  return (
    <div className="bg-[#0B1022]/90 border border-slate-800/80 rounded-2xl p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Waves className="w-4 h-4 text-[#00F5D4] shrink-0" />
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
      <div className="relative min-h-[124px] rounded-xl overflow-hidden border border-slate-800 bg-gradient-to-r from-[#0C223B] via-[#091629] to-[#050A14] px-3 py-6">
        {hasGoal && (
          <div
            aria-hidden="true"
            className="absolute right-3 inset-y-0 border-r-2 border-dashed border-amber-400/55 pointer-events-none z-0"
          />
        )}

        {/* Depth grid markers */}
        <div className="absolute inset-x-3 inset-y-1.5 flex justify-between pointer-events-none">
          {OCEAN_ZONES.map((zone, idx) => {
            const pct = Math.min(100, (idx / (OCEAN_ZONES.length - 1)) * 100);
            const meterMark = Math.round((maxScaleMeters * pct) / 100);
            return (
              <div
                key={zone.label}
                className="flex flex-col justify-between items-start h-full border-l border-slate-700/35 first:border-l-0 pl-1 first:pl-0"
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

        {/* Player krill divers positioned via GPU-composited translateX */}
        <div className="relative w-full flex flex-col justify-center gap-2 z-10">
          {visible.map((p) => {
            const ratio = Math.min(1, Math.max(0, p.depthMeters / maxScaleMeters));
            const pct = Math.min(98, Math.max(1.5, ratio * 96.5));
            const flipLeft = pct > 66;
            const isLeader = topDepth > 0 && p.depthMeters === topDepth;
            const isMe = p.id === myPlayerId;

            return (
              <div key={p.id} className="relative h-5 w-full flex items-center">
                {/* Subtle glowing dive trail */}
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 h-[3px] rounded-full origin-left transition-transform duration-500 ease-out motion-reduce:transition-none"
                  style={{
                    transform: `scaleX(${Math.max(0.015, pct / 100)})`,
                    background: `linear-gradient(90deg, ${p.color}14 0%, ${p.color}99 100%)`,
                  }}
                />

                {/* Smoothly gliding diver marker */}
                <div
                  className="absolute inset-x-0 flex items-center pointer-events-none transition-transform duration-500 ease-out motion-reduce:transition-none"
                  style={{ transform: `translateX(${pct}%)` }}
                >
                  <div
                    className={`inline-flex items-center gap-1.5 ${
                      flipLeft ? '-translate-x-full flex-row-reverse pr-0.5' : '-translate-x-2'
                    }`}
                  >
                    <PlayerAvatar
                      name={p.name}
                      color={p.color}
                      avatar={p.avatar}
                      size="xs"
                      glow={isLeader}
                      className="ring-2 ring-[#050A14]"
                    />
                    <span
                      className={`text-[11px] font-medium whitespace-nowrap ${
                        isMe ? 'text-[#00F5D4] font-semibold' : 'text-slate-100'
                      }`}
                    >
                      {p.name}
                    </span>
                    <span className="text-[10px] font-mono tabular-nums text-slate-400 hidden sm:inline whitespace-nowrap">
                      {p.depthMeters.toLocaleString('de-DE')} m
                    </span>
                    {isLeader && <Crown className="w-3 h-3 text-amber-400 shrink-0" />}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {sorted.length > 6 && (
        <p className="text-xs text-slate-400">
          Alle {sorted.length} Taucher werden in der Übersicht oben angezeigt.
        </p>
      )}
    </div>
  );
};

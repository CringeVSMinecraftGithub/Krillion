import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Check, Gift, Loader2, Sparkles, Star, X } from 'lucide-react';
import { REWARD_RARITY_LABELS } from '../shared/progression.ts';
import type {
  AccountPublic,
  AvatarAnimationId,
  AvatarFrameId,
  AvatarId,
  PetId,
  RewardDefinition,
  RewardRarity,
  ScratchTicket,
} from '../shared/types.ts';
import { PET_IMAGE_MAP, UNLOCKABLE_AVATAR_IMAGE_MAP } from '../utils/rewardAssets.ts';
import { soundFX } from '../utils/sound.ts';
import { AVATAR_ICON_MAP, PlayerAvatar } from './PlayerAvatar.tsx';

export interface ScratchRevealResult {
  ok: boolean;
  reward?: RewardDefinition | null;
  bonusStar?: boolean;
  error?: string;
}

interface ScratchCardModalProps {
  ticket: ScratchTicket;
  account: AccountPublic;
  onScratch: (ticketId: string) => Promise<ScratchRevealResult>;
  onEquipReward: (reward: RewardDefinition) => Promise<boolean>;
  onClose: () => void;
}

const CANVAS_W = 320;
const CANVAS_H = 190;
const REVEAL_THRESHOLD = 0.42;

const RARITY_STYLES: Record<RewardRarity, string> = {
  selten: 'text-sky-300',
  episch: 'text-violet-300',
  legendaer: 'text-amber-300',
};

export const ScratchCardModal: React.FC<ScratchCardModalProps> = ({
  ticket,
  account,
  onScratch,
  onEquipReward,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const moveCountRef = useRef(0);
  const scratchedRequestedRef = useRef(false);

  const [percent, setPercent] = useState(0);
  const [revealing, setRevealing] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [reward, setReward] = useState<RewardDefinition | null>(null);
  const [bonusStar, setBonusStar] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [equipping, setEquipping] = useState(false);
  const [equipped, setEquipped] = useState(false);

  // Paint metallic ocean-gold foil on mount
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = CANVAS_W * dpr;
    canvas.height = CANVAS_H * dpr;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    // Rich metallic foil gradient
    const grad = ctx.createLinearGradient(0, 0, CANVAS_W, CANVAS_H);
    grad.addColorStop(0, '#94A3B8');
    grad.addColorStop(0.28, '#E2E8F0');
    grad.addColorStop(0.55, '#FDE68A');
    grad.addColorStop(0.8, '#67E8F9');
    grad.addColorStop(1, '#64748B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Subtle diagonal shimmer lines
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 2;
    for (let x = -CANVAS_H; x < CANVAS_W + CANVAS_H; x += 22) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + CANVAS_H * 0.7, CANVAS_H);
      ctx.stroke();
    }
    ctx.restore();

    // Decorative wave crest
    ctx.save();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.lineWidth = 1.5;
    for (let y = 32; y < CANVAS_H; y += 38) {
      ctx.beginPath();
      for (let x = 0; x <= CANVAS_W; x += 20) {
        const wy = y + Math.sin((x / CANVAS_W) * Math.PI * 6) * 5;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
    ctx.restore();

    // Inner dashed frame
    ctx.save();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.strokeRect(12, 12, CANVAS_W - 24, CANVAS_H - 24);
    ctx.restore();

    // Foil label
    ctx.fillStyle = 'rgba(5, 8, 20, 0.85)';
    ctx.font = '800 17px "Outfit", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('HIER AUFRUBBELN', CANVAS_W / 2, CANVAS_H / 2 - 8);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
    ctx.font = '600 12px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('Mit Finger oder Maus freirubbeln', CANVAS_W / 2, CANVAS_H / 2 + 16);
  }, [ticket.id]);

  // Escape to close
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !revealing) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, revealing]);

  const triggerReveal = useCallback(async () => {
    if (scratchedRequestedRef.current || revealed) return;
    scratchedRequestedRef.current = true;
    setRevealing(true);
    setErrorMsg(null);
    const res = await onScratch(ticket.id);
    setRevealing(false);
    if (!res.ok) {
      scratchedRequestedRef.current = false;
      setErrorMsg(res.error || 'Los konnte nicht geöffnet werden.');
      return;
    }
    setReward(res.reward ?? null);
    setBonusStar(Boolean(res.bonusStar));
    setRevealed(true);
    setPercent(100);
    soundFX.playKrillion();
  }, [onScratch, revealed, ticket.id]);

  const computeScratchedRatio = useCallback((): number => {
    const canvas = canvasRef.current;
    if (!canvas) return 0;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return 0;
    const { width, height } = canvas;
    const data = ctx.getImageData(0, 0, width, height).data;
    const step = 16 * 4;
    let total = 0;
    let cleared = 0;
    for (let i = 3; i < data.length; i += step) {
      total += 1;
      if (data[i] < 40) cleared += 1;
    }
    return total > 0 ? cleared / total : 0;
  }, []);

  const getLocalPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 0, y: 0 };
    return {
      x: ((e.clientX - rect.left) / rect.width) * CANVAS_W,
      y: ((e.clientY - rect.top) / rect.height) * CANVAS_H,
    };
  };

  const eraseAt = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 36;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.restore();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (revealed || revealing) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getLocalPoint(e);
    lastPointRef.current = pt;
    eraseAt(pt, { x: pt.x + 0.1, y: pt.y + 0.1 });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || revealed || revealing) return;
    const pt = getLocalPoint(e);
    const prev = lastPointRef.current ?? pt;
    eraseAt(prev, pt);
    lastPointRef.current = pt;
    moveCountRef.current += 1;
    if (moveCountRef.current % 6 === 0) {
      const ratio = computeScratchedRatio();
      setPercent(Math.min(100, Math.round(ratio * 100)));
      if (ratio >= REVEAL_THRESHOLD) {
        drawingRef.current = false;
        void triggerReveal();
      }
    }
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPointRef.current = null;
    if (!revealed && !revealing) {
      const ratio = computeScratchedRatio();
      setPercent(Math.min(100, Math.round(ratio * 100)));
      if (ratio >= REVEAL_THRESHOLD) {
        void triggerReveal();
      }
    }
  };

  const handleEquip = async () => {
    if (!reward || equipping || equipped) return;
    setEquipping(true);
    const ok = await onEquipReward(reward);
    setEquipping(false);
    if (ok) {
      setEquipped(true);
    }
  };

  const renderRewardPreview = () => {
    if (bonusStar || !reward) {
      return (
        <div className="w-16 h-16 rounded-2xl bg-amber-400/15 border border-amber-300/60 flex items-center justify-center">
          <Star className="w-8 h-8 text-amber-300 fill-amber-300" />
        </div>
      );
    }
    if (reward.kind === 'pet') {
      const src = PET_IMAGE_MAP[reward.value as PetId];
      return (
        <div className="w-20 h-20 rounded-2xl overflow-hidden border-2 border-[#00F5D4]/70 bg-[#050814] shadow-lg">
          {src && <img src={src} alt={reward.label} className="w-full h-full object-cover" />}
        </div>
      );
    }
    if (reward.kind === 'icon') {
      const avatarId = reward.value as AvatarId;
      const src = UNLOCKABLE_AVATAR_IMAGE_MAP[avatarId];
      const Icon = AVATAR_ICON_MAP[avatarId];
      return (
        <div className="w-20 h-20 rounded-2xl overflow-hidden border-2 border-amber-300/70 bg-[#050814] flex items-center justify-center shadow-lg">
          {src ? (
            <img src={src} alt={reward.label} className="w-full h-full object-cover" />
          ) : (
            Icon && <Icon className="w-9 h-9 text-amber-300" strokeWidth={2.2} />
          )}
        </div>
      );
    }
    if (reward.kind === 'animation') {
      return (
        <PlayerAvatar
          name={account.displayName}
          color={account.color}
          avatar={account.avatar}
          customAvatarUrl={account.useCustomAvatar ? account.customAvatarUrl : undefined}
          avatarAnimation={reward.value as AvatarAnimationId}
          size="lg"
        />
      );
    }
    return (
      <PlayerAvatar
        name={account.displayName}
        color={account.color}
        avatar={account.avatar}
        customAvatarUrl={account.useCustomAvatar ? account.customAvatarUrl : undefined}
        avatarFrame={reward.value as AvatarFrameId}
        size="lg"
      />
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="scratch-modal-title"
      className="fixed inset-0 z-50 bg-[#050814]/80 backdrop-blur-md flex items-center justify-center p-4"
      onClick={() => {
        if (!revealing) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.22 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-[#0B1022] border border-amber-300/35 p-6 flex flex-col gap-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Gift className="w-5 h-5 text-amber-300 shrink-0" />
            <div>
              <h2 id="scratch-modal-title" className="text-lg font-extrabold text-slate-50">
                Rubbellos
              </h2>
              <p className="text-xs text-slate-400">{ticket.reason}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={revealing}
            aria-label="Schließen"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scratch Surface */}
        <div className="relative mx-auto w-full max-w-[320px] aspect-[320/190] rounded-2xl overflow-hidden border border-slate-700 bg-[#070B18] select-none">
          {/* Underneath content */}
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-4 gap-2">
            {revealing ? (
              <div className="flex flex-col items-center gap-2 text-amber-200">
                <Loader2 className="w-7 h-7 animate-spin" />
                <span className="text-xs font-semibold">Öffne Belohnung...</span>
              </div>
            ) : revealed ? (
              <motion.div
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                className="flex flex-col items-center gap-2"
              >
                {renderRewardPreview()}
                <div className="flex flex-col items-center">
                  <span
                    className={`text-[11px] font-bold uppercase tracking-wider ${
                      reward ? RARITY_STYLES[reward.rarity] : 'text-amber-300'
                    }`}
                  >
                    {reward ? REWARD_RARITY_LABELS[reward.rarity] : 'Alle gesammelt'}
                  </span>
                  <h3 className="text-lg font-extrabold text-slate-50 leading-tight">
                    {reward ? reward.label : '+1 Bonus-Stern'}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5 max-w-[260px]">
                    {reward
                      ? reward.description
                      : 'Du besitzt schon alle Belohnungen – dein Sternenzähler steigt!'}
                  </p>
                </div>
              </motion.div>
            ) : (
              <div className="flex flex-col items-center gap-2 text-slate-400">
                <Sparkles className="w-8 h-8 text-[#00F5D4]/80" />
                <span className="text-xs font-semibold text-slate-300">
                  Weiter rubbeln zum Aufdecken
                </span>
              </div>
            )}
          </div>

          {/* Interactive foil canvas */}
          {!revealed && (
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="absolute inset-0 w-full h-full cursor-crosshair touch-none"
            />
          )}
        </div>

        {errorMsg && (
          <p className="text-xs font-semibold text-[#FF2A85] text-center">{errorMsg}</p>
        )}

        <div className="flex flex-col gap-2">
          {!revealed ? (
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {percent}% freigerubbelt
              </span>
              <button
                type="button"
                disabled={revealing}
                onClick={() => void triggerReveal()}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs font-bold text-slate-100 transition-colors"
              >
                Komplett freilegen
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-end gap-2">
              {reward && (
                <button
                  type="button"
                  disabled={equipping || equipped}
                  onClick={() => void handleEquip()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#00F5D4] hover:bg-cyan-300 disabled:bg-teal-900 disabled:text-teal-200 text-slate-950 font-extrabold text-xs transition-colors"
                >
                  {equipped ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Ausgerüstet</span>
                    </>
                  ) : equipping ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Speichere...</span>
                    </>
                  ) : (
                    <span>Sofort ausrüsten</span>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-100 transition-colors"
              >
                Schließen
              </button>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
};

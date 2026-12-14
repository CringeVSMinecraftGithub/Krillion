import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Clock,
  Copy,
  Crown,
  Flame,
  Heart,
  Link2,
  LogOut,
  Pause,
  Play,
  RotateCcw,
  Send,
  SkipForward,
  Skull,
  Sparkles,
  Square,
  Trophy,
  UserX,
  Users,
  Zap,
} from 'lucide-react';
import {
  RARITY_LABELS,
  type ClientToServerMessage,
  type PlayerInfo,
  type RarityTier,
  type RoomSettings,
  type RoomStatePayload,
  type WordValidationResult,
} from '../shared/types.ts';
import { soundFX } from '../utils/sound.ts';
import { DepthVisualizer } from './DepthVisualizer.tsx';
import { LobbySettingsPanel } from './LobbySettingsPanel.tsx';

interface GameArenaProps {
  room: RoomStatePayload;
  serverOffsetMs: number;
  lastWordFeedback: WordValidationResult | null;
  onSendMessage: (msg: ClientToServerMessage) => boolean;
  onUpdateName: (name: string) => void;
  onLeaveRoom: () => void;
  onNotify: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}

function getTierColor(tier: RarityTier): string {
  switch (tier) {
    case 'krillion':
      return 'text-amber-300';
    case 'tiefsee':
      return 'text-[#00F5D4]';
    case 'schwarm':
      return 'text-sky-300';
    case 'plankton':
      return 'text-slate-300';
    default:
      return 'text-[#FF2A85]';
  }
}

export const GameArena: React.FC<GameArenaProps> = ({
  room,
  serverOffsetMs,
  lastWordFeedback,
  onSendMessage,
  onUpdateName,
  onLeaveRoom,
  onNotify,
}) => {
  const me = room.players.find((p) => p.id === room.myPlayerId);
  const isHost = Boolean(me?.isHost);
  const isMyTurn = room.phase === 'PLAYING' && room.activePlayerId === room.myPlayerId;
  const activePlayer = room.players.find((p) => p.id === room.activePlayerId);

  const [wordInput, setWordInput] = useState('');
  const [nameEdit, setNameEdit] = useState(me?.name ?? '');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const lastTickSecRef = useRef<number | null>(null);
  const prevTurnNumberRef = useRef<number>(0);
  const prevEventIdRef = useRef<number>(0);

  useEffect(() => {
    if (me?.name) setNameEdit(me.name);
  }, [me?.name]);

  // Smooth 50ms timer tick for live turn bar
  useEffect(() => {
    if (room.phase !== 'COUNTDOWN' && room.phase !== 'PLAYING') return;
    const id = window.setInterval(() => setNowMs(Date.now()), 50);
    return () => window.clearInterval(id);
  }, [room.phase]);

  // Auto-focus input + chime when it becomes my turn
  useEffect(() => {
    if (room.phase === 'PLAYING' && isMyTurn && prevTurnNumberRef.current !== room.turnNumber) {
      prevTurnNumberRef.current = room.turnNumber;
      setWordInput('');
      lastTickSecRef.current = null;
      soundFX.playYourTurn();
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [room.phase, isMyTurn, room.turnNumber]);

  // Trigger shake & clear input on wrong attempt during active turn
  useEffect(() => {
    if (lastWordFeedback && !lastWordFeedback.accepted) {
      setShakeKey((k) => k + 1);
      setWordInput('');
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [lastWordFeedback]);

  // Life-lost sound effect on turn events
  useEffect(() => {
    const ev = room.lastTurnEvent;
    if (!ev || ev.id === prevEventIdRef.current) return;
    prevEventIdRef.current = ev.id;
    if (ev.type === 'life_lost' || ev.type === 'eliminated') {
      soundFX.playLifeLost();
    }
  }, [room.lastTurnEvent]);

  const syncedNow = nowMs + serverOffsetMs;
  const activeEndsAt = room.turnEndsAt ?? room.roundEndsAt;

  const remainingMs =
    room.phase === 'PLAYING' && activeEndsAt
      ? Math.max(0, activeEndsAt - syncedNow)
      : room.phase === 'PAUSED' && room.pausedRemainingMs
        ? room.pausedRemainingMs
        : room.phase === 'COUNTDOWN' && room.countdownEndsAt
          ? Math.max(0, room.countdownEndsAt - syncedNow)
          : 0;

  const remainingSec = Math.ceil(remainingMs / 1000);
  const remainingFormatted = (remainingMs / 1000).toFixed(1);

  useEffect(() => {
    if (room.phase !== 'PLAYING') return;
    if (remainingSec <= 3 && remainingSec >= 1 && lastTickSecRef.current !== remainingSec) {
      lastTickSecRef.current = remainingSec;
      soundFX.playTick();
    }
  }, [remainingSec, room.phase]);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedCode(true);
      onNotify(`Code ${room.code} kopiert!`, 'success');
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {}
  };

  const copyInviteLink = async () => {
    const url = `${window.location.origin}/?room=${room.code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      onNotify('Einladungslink kopiert!', 'success');
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      onNotify(url, 'info');
    }
  };

  const handleSubmitWord = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = wordInput.trim();
    if (!clean || !isMyTurn) return;
    onSendMessage({ type: 'submit_word', word: clean });
    setWordInput('');
    inputRef.current?.focus();
  };

  const handleNameSave = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = nameEdit.trim();
    if (!clean) return;
    onUpdateName(clean);
    onSendMessage({ type: 'update_name', name: clean });
  };

  const handleUpdateSettings = (patch: Partial<RoomSettings>) => {
    onSendMessage({ type: 'update_settings', settings: patch });
  };

  const sortedPlayers = [...room.players].sort((a, b) => {
    if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
    return b.score - a.score;
  });

  const turnDurationMs = (room.settings.turnDurationSec || 8) * 1000;
  const progressPct =
    room.phase === 'PLAYING'
      ? Math.min(100, Math.max(0, (remainingMs / turnDurationMs) * 100))
      : room.phase === 'PAUSED' && room.pausedRemainingMs
        ? Math.min(100, Math.max(0, (room.pausedRemainingMs / turnDurationMs) * 100))
        : 0;

  // ========================== LOBBY VIEW ==========================
  if (room.phase === 'LOBBY') {
    return (
      <div className="max-w-6xl mx-auto w-full flex flex-col gap-6">
        {/* Compact Neon Lobby Header */}
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-[#0B1022]/90 border border-slate-800/90 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
        >
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>{room.settings.isPublic ? 'Öffentlich' : 'Privat'}</span>
              <span>·</span>
              <span className="font-mono tabular-nums">
                {room.players.length}/{room.settings.maxPlayers} Spieler
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums">{room.settings.turnDurationSec}s Zug</span>
              <span>·</span>
              <span className="font-mono tabular-nums">{room.settings.startingLives} ❤️</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-50">
              Lobby{' '}
              <span className="font-mono tracking-widest text-[#00F5D4]">{room.code}</span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={copyCode}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#070B18] border border-slate-700 hover:border-[#00F5D4]/60 text-xs font-semibold text-slate-100 transition-colors"
            >
              {copiedCode ? (
                <Check className="w-3.5 h-3.5 text-[#00F5D4]" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-slate-400" />
              )}
              <span>Code</span>
            </button>

            <button
              type="button"
              onClick={copyInviteLink}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#070B18] border border-slate-700 hover:border-[#00F5D4]/60 text-xs font-semibold text-slate-100 transition-colors"
            >
              {copiedLink ? (
                <Check className="w-3.5 h-3.5 text-[#00F5D4]" />
              ) : (
                <Link2 className="w-3.5 h-3.5 text-[#00F5D4]" />
              )}
              <span>Link teilen</span>
            </button>

            <button
              type="button"
              onClick={onLeaveRoom}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800/80 hover:bg-[#FF2A85]/20 hover:text-rose-200 text-xs font-semibold text-slate-300 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Verlassen</span>
            </button>
          </div>
        </motion.div>

        {/* Host sees Players + Settings; Guests see centered Players Lobby ONLY */}
        <div
          className={
            isHost
              ? 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-start'
              : 'max-w-2xl mx-auto w-full'
          }
        >
          <div className={isHost ? 'lg:col-span-5 flex flex-col gap-5' : 'flex flex-col gap-5'}>
            <div className="bg-[#0B1022]/90 border border-slate-800/90 rounded-2xl p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#00F5D4]" />
                  <h2 className="text-base font-bold text-slate-100">Spieler</h2>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {room.players.length}/{room.settings.maxPlayers}
                </span>
              </div>

              <form onSubmit={handleNameSave} className="flex gap-2">
                <input
                  type="text"
                  value={nameEdit}
                  maxLength={22}
                  onChange={(e) => setNameEdit(e.target.value)}
                  placeholder="Dein Name"
                  className="flex-1 min-w-0 rounded-xl bg-[#070B18] border border-slate-800 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-[#00F5D4]"
                />
                <button
                  type="submit"
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
                >
                  OK
                </button>
              </form>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
                <AnimatePresence>
                  {room.players.map((p) => (
                    <motion.div
                      key={p.id}
                      layout
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#070B18] border border-slate-800/90"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{
                            backgroundColor: p.color,
                            boxShadow: `0 0 10px ${p.color}`,
                          }}
                        />
                        <span className="text-sm font-semibold text-slate-100 truncate">
                          {p.name}
                          {p.id === room.myPlayerId && (
                            <span className="text-xs text-slate-400 ml-1">(Du)</span>
                          )}
                        </span>
                        {p.isHost && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-xs font-semibold ${
                            !p.connected
                              ? 'text-amber-400'
                              : p.isHost || p.isReady
                                ? 'text-[#00F5D4]'
                                : 'text-slate-500'
                          }`}
                        >
                          {!p.connected
                            ? 'Offline'
                            : p.isHost
                              ? 'Host'
                              : p.isReady
                                ? 'Bereit'
                                : 'Wartet'}
                        </span>
                        {isHost && p.id !== room.myPlayerId && (
                          <button
                            type="button"
                            onClick={() =>
                              onSendMessage({ type: 'kick_player', targetPlayerId: p.id })
                            }
                            className="p-1 text-slate-500 hover:text-[#FF2A85]"
                          >
                            <UserX className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>

              <div className="pt-2">
                {isHost ? (
                  <motion.button
                    whileHover={{ scale: 1.01 }}
                    whileTap={{ scale: 0.98 }}
                    type="button"
                    onClick={() => onSendMessage({ type: 'start_game' })}
                    className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-[#00F5D4] to-cyan-400 text-slate-950 font-extrabold text-sm shadow-lg shadow-cyan-500/20 flex items-center justify-center gap-2"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Spiel starten</span>
                  </motion.button>
                ) : (
                  <motion.button
                    whileHover={{ scale: 1.01 }}
                    whileTap={{ scale: 0.98 }}
                    type="button"
                    onClick={() => onSendMessage({ type: 'toggle_ready' })}
                    className={`w-full py-3.5 px-4 rounded-xl font-bold text-sm border transition-all ${
                      me?.isReady
                        ? 'bg-[#00F5D4]/20 text-[#00F5D4] border-[#00F5D4]/50'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700'
                    }`}
                  >
                    {me?.isReady ? 'Bereit!' : 'Bereit melden'}
                  </motion.button>
                )}
              </div>
            </div>
          </div>

          {/* ONLY the Host sees LobbySettingsPanel */}
          {isHost && (
            <div className="lg:col-span-7">
              <LobbySettingsPanel
                settings={room.settings}
                onUpdateSettings={handleUpdateSettings}
                onNotify={onNotify}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  // ========================== GAME OVER VIEW ==========================
  if (room.phase === 'GAME_OVER') {
    const winner = sortedPlayers[0];
    return (
      <div className="max-w-4xl mx-auto w-full flex flex-col gap-6">
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          className="bg-[#0B1022]/95 border border-[#00F5D4]/30 neon-card-cyan rounded-2xl p-8 flex flex-col items-center text-center gap-4"
        >
          <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center">
            <Trophy className="w-8 h-8 text-amber-300" />
          </div>
          <div>
            <span className="text-xs font-semibold text-[#00F5D4]">
              Spiel beendet · {room.turnNumber} Züge
            </span>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-50 mt-1">
              {winner ? `${winner.name} gewinnt!` : 'Runde beendet'}
            </h1>
            {winner && (
              <p className="text-sm font-mono tabular-nums text-slate-300 mt-1">
                {winner.depthMeters.toLocaleString('de-DE')} m · {winner.score} Pkt
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {isHost ? (
              <motion.button
                whileTap={{ scale: 0.97 }}
                type="button"
                onClick={() => onSendMessage({ type: 'restart_lobby' })}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#00F5D4] hover:bg-cyan-300 text-slate-950 font-extrabold text-sm"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Neue Runde</span>
              </motion.button>
            ) : (
              <span className="text-xs text-slate-400">Warte auf Host...</span>
            )}
            <button
              type="button"
              onClick={onLeaveRoom}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-semibold"
            >
              <LogOut className="w-4 h-4" />
              <span>Verlassen</span>
            </button>
          </div>
        </motion.div>

        <DepthVisualizer
          players={room.players}
          myPlayerId={room.myPlayerId}
          totalRounds={room.settings.totalRounds}
        />

        <div className="bg-[#0B1022]/90 border border-slate-800 rounded-2xl p-5 overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs text-slate-400">
                <th className="py-2 pr-3">#</th>
                <th className="py-2 pr-3">Spieler</th>
                <th className="py-2 pr-3 text-right">Tiefe</th>
                <th className="py-2 pr-3 text-right">Leben</th>
                <th className="py-2 pr-3 text-right">Wörter</th>
                <th className="py-2">Top-Wort</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {sortedPlayers.map((p, idx) => (
                <tr key={p.id}>
                  <td className="py-3 pr-3 font-mono tabular-nums text-slate-400">{idx + 1}</td>
                  <td className="py-3 pr-3 font-semibold text-slate-100">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: p.color }}
                      />
                      <span>{p.name}</span>
                      {idx === 0 && <Crown className="w-3.5 h-3.5 text-amber-400" />}
                    </div>
                  </td>
                  <td className="py-3 pr-3 text-right font-mono tabular-nums text-[#00F5D4]">
                    {p.depthMeters.toLocaleString('de-DE')} m
                  </td>
                  <td className="py-3 pr-3 text-right font-mono tabular-nums text-[#FF2A85]">
                    {p.lives}/{p.maxLives}
                  </td>
                  <td className="py-3 pr-3 text-right font-mono tabular-nums text-slate-300">
                    {p.correctWordsTotal}
                  </td>
                  <td className="py-3 text-slate-200">
                    {p.bestSingleWord ? `${p.bestSingleWord.word} (${p.bestSingleWord.points})` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // ========================== ACTIVE TURN-BASED ARENA ==========================
  return (
    <div className="max-w-6xl mx-auto w-full flex flex-col gap-5">
      {/* Compact HUD */}
      <div className="bg-[#0B1022]/90 border border-slate-800/90 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-xs sm:text-sm font-semibold">
          <span className="text-[#00F5D4] font-mono tabular-nums">
            Aufgabe {room.currentRound}/{room.settings.totalRounds}
          </span>
          <span className="text-slate-600">·</span>
          <span className="text-slate-300 font-mono tabular-nums">Zug #{room.turnNumber}</span>
          {room.currentPrompt && (
            <>
              <span className="text-slate-600 hidden sm:inline">·</span>
              <span className="text-slate-400 hidden sm:inline">
                {room.currentPrompt.categoryLabel}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          {(room.phase === 'PLAYING' || room.phase === 'PAUSED') && (
            <div className="flex items-center gap-1.5 font-mono tabular-nums text-lg font-extrabold">
              <Clock
                className={`w-4 h-4 ${
                  room.phase === 'PAUSED'
                    ? 'text-amber-400'
                    : remainingMs <= 3000
                      ? 'text-[#FF2A85]'
                      : 'text-[#00F5D4]'
                }`}
              />
              <span
                className={
                  room.phase === 'PAUSED'
                    ? 'text-amber-300'
                    : remainingMs <= 3000
                      ? 'text-[#FF2A85]'
                      : 'text-slate-50'
                }
              >
                {room.phase === 'PAUSED' ? 'PAUSE' : `${remainingFormatted}s`}
              </span>
            </div>
          )}

          {isHost && (
            <div className="flex items-center gap-1">
              {room.phase === 'PLAYING' && (
                <button
                  type="button"
                  onClick={() => onSendMessage({ type: 'pause_game' })}
                  title="Pause"
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200"
                >
                  <Pause className="w-3.5 h-3.5" />
                </button>
              )}
              {room.phase === 'PAUSED' && (
                <button
                  type="button"
                  onClick={() => onSendMessage({ type: 'resume_game' })}
                  title="Weiter"
                  className="p-2 rounded-xl bg-[#00F5D4]/20 text-[#00F5D4]"
                >
                  <Play className="w-3.5 h-3.5" />
                </button>
              )}
              {(room.phase === 'PLAYING' || room.phase === 'PAUSED') && (
                <button
                  type="button"
                  onClick={() => onSendMessage({ type: 'end_round_early' })}
                  title="Nächste Aufgabe"
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onSendMessage({ type: 'end_game' })}
                title="Beenden"
                className="p-2 rounded-xl bg-slate-800 hover:bg-[#FF2A85]/20 hover:text-rose-300 text-slate-300"
              >
                <Square className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onLeaveRoom}
            title="Verlassen"
            className="p-2 rounded-xl bg-slate-800/70 hover:bg-slate-700 text-slate-400 hover:text-slate-100"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Interactive Player Turn Cards Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {room.players.map((p: PlayerInfo) => {
          const isTurn = room.phase === 'PLAYING' && room.activePlayerId === p.id;
          const isMe = p.id === room.myPlayerId;
          return (
            <motion.div
              key={p.id}
              layout
              animate={{
                scale: isTurn ? 1.03 : 1,
                opacity: p.eliminated ? 0.42 : 1,
              }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              className={`relative rounded-2xl p-3.5 border transition-colors overflow-hidden ${
                isTurn
                  ? isMe
                    ? 'bg-[#0C1D2E] border-[#00F5D4] neon-card-cyan'
                    : 'bg-[#17112B] border-[#FF2A85] neon-card-magenta'
                  : 'bg-[#0B1022]/85 border-slate-800/90'
              }`}
            >
              {/* Active turn animated progress strip */}
              {isTurn && (
                <div className="absolute inset-x-0 top-0 h-1 bg-slate-900">
                  <div
                    className={`h-full transition-[width] duration-75 ease-linear ${
                      remainingMs <= 3000 ? 'bg-[#FF2A85]' : 'bg-[#00F5D4]'
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{
                      backgroundColor: p.color,
                      boxShadow: isTurn ? `0 0 12px ${p.color}` : 'none',
                    }}
                  />
                  <span className="text-sm font-bold text-slate-100 truncate">
                    {p.name}
                    {isMe && <span className="text-[11px] text-slate-400 ml-1">(Du)</span>}
                  </span>
                </div>
                <span className="text-xs font-mono tabular-nums font-bold text-[#00F5D4] shrink-0">
                  {p.depthMeters} m
                </span>
              </div>

              {/* Hearts + Status */}
              <div className="flex items-center justify-between gap-2 mt-2.5">
                <div className="flex items-center gap-1">
                  {Array.from({ length: p.maxLives }).map((_, i) => (
                    <motion.span
                      key={i}
                      animate={{ scale: i < p.lives ? 1 : 0.75 }}
                      className={i < p.lives ? 'text-[#FF2A85]' : 'text-slate-700'}
                    >
                      <Heart className={`w-3.5 h-3.5 ${i < p.lives ? 'fill-current' : ''}`} />
                    </motion.span>
                  ))}
                </div>

                {p.eliminated ? (
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                    <Skull className="w-3 h-3" /> Raus
                  </span>
                ) : isTurn ? (
                  <span
                    className={`text-[11px] font-extrabold tracking-wide ${
                      isMe ? 'text-[#00F5D4]' : 'text-[#FF2A85]'
                    }`}
                  >
                    {isMe ? 'DU BIST DRAN!' : 'TIPPT...'}
                  </span>
                ) : p.lastWord ? (
                  <span className="text-[11px] text-slate-400 truncate max-w-[100px]">
                    {p.lastWord.word}
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-500">Wartet</span>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Center Prompt + Action Zone */}
      {room.phase === 'COUNTDOWN' ? (
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="bg-[#0B1022]/90 border border-[#00F5D4]/30 neon-card-cyan rounded-2xl p-12 flex flex-col items-center justify-center text-center gap-2"
        >
          <span className="text-xs font-bold text-[#00F5D4]">GLEICH GEHT’S LOS</span>
          <div className="text-7xl font-extrabold font-mono tabular-nums text-slate-50">
            {Math.max(1, remainingSec)}
          </div>
        </motion.div>
      ) : (
        room.currentPrompt && (
          <div className="bg-[#0B1022]/95 border border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col gap-5 relative overflow-hidden">
            {/* Turn Event Floating Feedback */}
            <AnimatePresence mode="wait">
              {room.lastTurnEvent && (
                <motion.div
                  key={room.lastTurnEvent.id}
                  initial={{ opacity: 0, y: -12, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0 }}
                  className={`self-start inline-flex items-center gap-2 text-xs font-bold px-3 py-1 rounded-lg ${
                    room.lastTurnEvent.type === 'accepted'
                      ? 'bg-[#00F5D4]/15 text-[#00F5D4]'
                      : 'bg-[#FF2A85]/15 text-[#FF2A85]'
                  }`}
                >
                  {room.lastTurnEvent.type === 'accepted' ? (
                    <>
                      <Zap className="w-3.5 h-3.5" />
                      <span>
                        {room.lastTurnEvent.playerName}: „{room.lastTurnEvent.word}“ (+
                        {(room.lastTurnEvent.points ?? 0) * 10} m)
                      </span>
                    </>
                  ) : (
                    <>
                      <Flame className="w-3.5 h-3.5" />
                      <span>
                        {room.lastTurnEvent.playerName}{' '}
                        {room.lastTurnEvent.type === 'eliminated'
                          ? 'ist ausgeschieden!'
                          : 'verliert 1 ❤️!'}
                      </span>
                    </>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Prompt */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span>{room.currentPrompt.categoryLabel}</span>
                <span>·</span>
                <span className="capitalize">{room.settings.difficulty}</span>
                {room.settings.umlautPolicy !== 'erlaubt' && (
                  <>
                    <span>·</span>
                    <span className="text-amber-300">
                      {room.settings.umlautPolicy === 'verboten'
                        ? 'Ohne ä/ö/ü/ß'
                        : 'Umlaut/ß Pflicht'}
                    </span>
                  </>
                )}
              </div>
              <h1 className="text-2xl sm:text-4xl font-extrabold text-slate-50 leading-tight text-balance">
                {room.currentPrompt.promptText}
              </h1>
              <p className="text-xs sm:text-sm text-slate-400">
                {room.currentPrompt.constraintHint}
              </p>
            </div>

            {/* Active Input vs Waiting */}
            {room.phase === 'PAUSED' ? (
              <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-4 flex items-center justify-between text-sm text-amber-200">
                <span>Spiel pausiert</span>
                {isHost && (
                  <button
                    type="button"
                    onClick={() => onSendMessage({ type: 'resume_game' })}
                    className="px-3.5 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-bold text-xs"
                  >
                    Fortsetzen
                  </button>
                )}
              </div>
            ) : me?.eliminated ? (
              <div className="rounded-xl bg-[#FF2A85]/10 border border-[#FF2A85]/30 p-4 flex items-center gap-3 text-sm text-rose-200">
                <Skull className="w-5 h-5 text-[#FF2A85]" />
                <span>Keine Leben mehr – du schaust den restlichen Spielern zu.</span>
              </div>
            ) : isMyTurn ? (
              <motion.form
                key={`turn-form-${shakeKey}`}
                animate={shakeKey > 0 ? { x: [-10, 10, -7, 7, 0] } : {}}
                transition={{ duration: 0.32 }}
                onSubmit={handleSubmitWord}
                className="flex flex-col gap-2.5"
              >
                <div className="flex gap-2.5 neon-input-glow rounded-xl">
                  <input
                    ref={inputRef}
                    type="text"
                    value={wordInput}
                    onChange={(e) => setWordInput(e.target.value)}
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder="Schnell eingeben + Enter..."
                    className="flex-1 min-w-0 rounded-xl bg-[#070B18] border-2 border-[#00F5D4]/70 px-4 py-4 text-lg sm:text-xl font-semibold text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-[#00F5D4]"
                  />
                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    type="submit"
                    className="px-5 py-4 rounded-xl bg-[#00F5D4] hover:bg-cyan-300 text-slate-950 font-extrabold text-sm flex items-center gap-2 shrink-0"
                  >
                    <Send className="w-4 h-4" />
                    <span className="hidden sm:inline">Enter</span>
                  </motion.button>
                </div>

                {lastWordFeedback && !lastWordFeedback.accepted && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#FF2A85] font-semibold">
                    <span>{lastWordFeedback.reason} (Tipp weiter!)</span>
                    {lastWordFeedback.suggestion && (
                      <button
                        type="button"
                        onClick={() => {
                          setWordInput(lastWordFeedback.suggestion ?? '');
                          inputRef.current?.focus();
                        }}
                        className="text-[#00F5D4] hover:underline"
                      >
                        Meintest du „{lastWordFeedback.suggestion}“?
                      </button>
                    )}
                  </div>
                )}
              </motion.form>
            ) : (
              <div className="rounded-xl bg-[#070B18] border border-slate-800 p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Sparkles className="w-4 h-4 text-[#FF2A85] animate-pulse" />
                  <span className="text-sm font-semibold text-slate-200">
                    {activePlayer ? `${activePlayer.name} ist am Zug...` : 'Nächster Zug...'}
                  </span>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {remainingFormatted}s
                </span>
              </div>
            )}

            {/* Used Words Stream in Current Prompt */}
            {room.usedWordsInRound.length > 0 && (
              <div className="pt-3 border-t border-slate-800/80 flex flex-col gap-2">
                <span className="text-xs text-slate-400">Bereits genannt (gesperrt):</span>
                <div className="flex flex-wrap gap-2">
                  <AnimatePresence>
                    {room.usedWordsInRound.map((entry, idx) => (
                      <motion.div
                        key={`${entry.word}-${idx}`}
                        initial={{ opacity: 0, scale: 0.8 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#070B18] border border-slate-800 text-xs"
                      >
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: entry.playerColor }}
                        />
                        <span className="font-semibold text-slate-100">{entry.word}</span>
                        <span className={`font-mono ${getTierColor(entry.tier)}`}>
                          +{entry.points}
                        </span>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              </div>
            )}
          </div>
        )
      )}

      <DepthVisualizer
        players={room.players}
        myPlayerId={room.myPlayerId}
        totalRounds={room.settings.totalRounds}
      />
    </div>
  );
};

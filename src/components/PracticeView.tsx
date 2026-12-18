import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  Flame,
  Info,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  PLAYABLE_CATEGORIES,
  RARITY_LABELS,
  type CategoryId,
  type Difficulty,
  type PracticePromptPublic,
  type RarityTier,
  type WordValidationResult,
} from '../shared/types.ts';
import { apiUrl } from '../utils/api.ts';
import { soundFX } from '../utils/sound.ts';

interface PracticeEntry {
  word: string;
  points: number;
  depthMeters: number;
  tier: RarityTier;
  reason: string;
}

const DIFFICULTY_OPTIONS: Array<{ id: Difficulty | 'alle'; label: string }> = [
  { id: 'alle', label: 'Alle' },
  { id: 'leicht', label: 'Leicht' },
  { id: 'mittel', label: 'Mittel' },
  { id: 'schwer', label: 'Schwer' },
];

const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  leicht: 'Leicht',
  mittel: 'Mittel',
  schwer: 'Schwer',
};

function tierTextClass(tier: RarityTier): string {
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
      return 'text-rose-300';
  }
}

export const PracticeView: React.FC = () => {
  const [category, setCategory] = useState<CategoryId | 'alle'>('alle');
  const [difficulty, setDifficulty] = useState<Difficulty | 'alle'>('alle');
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [prompt, setPrompt] = useState<PracticePromptPublic | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [wordInput, setWordInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<WordValidationResult | null>(null);
  const [localHint, setLocalHint] = useState<string | null>(null);
  const [entries, setEntries] = useState<PracticeEntry[]>([]);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [totalWords, setTotalWords] = useState(0);
  const [totalDepth, setTotalDepth] = useState(0);
  const [showExamples, setShowExamples] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const loadPrompt = useCallback(
    async (cat: CategoryId | 'alle', diff: Difficulty | 'alle', excludeId?: string) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoading(true);
      setLoadError(null);
      try {
        const params = new URLSearchParams();
        if (cat !== 'alle') params.set('category', cat);
        if (diff !== 'alle') params.set('difficulty', diff);
        if (excludeId) params.set('excludeId', excludeId);
        const res = await fetch(apiUrl(`/api/practice?${params.toString()}`), {
          signal: ctrl.signal,
          cache: 'no-store',
        });
        const data = await res.json();
        if (!res.ok || !data?.ok || !data?.prompt) {
          setLoadError(data?.error || 'Frage konnte nicht geladen werden.');
          return;
        }
        setPrompt(data.prompt as PracticePromptPublic);
        if (data.counts && typeof data.counts === 'object') {
          setCounts(data.counts as Record<string, number>);
        }
        setEntries([]);
        setFeedback(null);
        setLocalHint(null);
        setWordInput('');
        setShowExamples(false);
        window.setTimeout(() => inputRef.current?.focus(), 40);
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setLoadError('Verbindung zum Server fehlgeschlagen.');
        }
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadPrompt(category, difficulty);
    return () => abortRef.current?.abort();
  }, [category, difficulty, loadPrompt]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt || submitting) return;
    const clean = wordInput.replace(/\s+/g, ' ').trim();
    if (!clean) return;
    if (clean.length < 2) {
      soundFX.playRejected();
      setLocalHint('Bitte gib mindestens 2 Zeichen ein.');
      inputRef.current?.focus();
      return;
    }
    const lower = clean.toLowerCase();
    if (entries.some((item) => item.word.toLowerCase() === lower)) {
      soundFX.playRejected();
      setLocalHint(`„${clean}“ hast du bei dieser Frage schon genannt.`);
      setWordInput('');
      inputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setLocalHint(null);
    setWordInput('');
    try {
      const res = await fetch(apiUrl('/api/practice'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ promptId: prompt.id, word: clean }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok || !data?.result) {
        soundFX.playRejected();
        setLocalHint(data?.error || 'Prüfung fehlgeschlagen.');
        return;
      }
      const result = data.result as WordValidationResult;
      setFeedback(result);
      if (result.accepted) {
        const displayWord = result.word || clean;
        const alreadyListed = entries.some(
          (item) => item.word.toLowerCase() === displayWord.toLowerCase()
        );
        if (alreadyListed) {
          soundFX.playRejected();
          setLocalHint(`„${displayWord}“ wurde schon gezählt.`);
          return;
        }
        if (result.rarityTier === 'krillion') soundFX.playKrillion();
        else soundFX.playAccepted();
        setEntries((prev) => [
          {
            word: displayWord,
            points: result.points,
            depthMeters: result.depthMeters,
            tier: result.rarityTier,
            reason: result.reason,
          },
          ...prev,
        ]);
        setTotalWords((n) => n + 1);
        setTotalDepth((d) => d + (result.depthMeters ?? result.points * 10));
        setStreak((s) => {
          const next = s + 1;
          setBestStreak((b) => Math.max(b, next));
          return next;
        });
      } else {
        soundFX.playRejected();
        setStreak(0);
      }
    } catch {
      soundFX.playRejected();
      setLocalHint('Verbindung zum Server fehlgeschlagen.');
    } finally {
      setSubmitting(false);
      inputRef.current?.focus();
    }
  };

  const totalPromptCount = Object.values(counts).reduce((sum, n) => sum + (Number(n) || 0), 0);

  return (
    <div className="max-w-4xl mx-auto w-full flex flex-col gap-5">
      {/* Header & Practice Notice */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-50">
            Übungsmodus
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Trainiere Kategorien und entdecke seltene Wörter ganz ohne Zeitdruck.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs sm:text-sm font-mono tabular-nums text-slate-300">
          <div className="flex items-center gap-1.5">
            <Flame className={`w-4 h-4 ${streak > 0 ? 'text-amber-300' : 'text-slate-600'}`} />
            <span>Serie {streak}</span>
            {bestStreak > 1 && <span className="text-slate-500">(Best {bestStreak})</span>}
          </div>
          <span className="text-slate-700">|</span>
          <span>{totalWords} Treffer</span>
          <span className="text-slate-700">|</span>
          <span className="text-[#00F5D4]">{totalDepth.toLocaleString('de-DE')} m</span>
        </div>
      </div>

      <div className="rounded-xl bg-[#0B1022]/85 border border-slate-800/90 px-4 py-2.5 flex items-center gap-2.5 text-xs text-slate-300">
        <Info className="w-4 h-4 text-cyan-300 shrink-0" />
        <span>
          Im Übungsmodus sammelst du keine XP, keinen Quest-Fortschritt und keine Auszeichnungen.
        </span>
      </div>

      {/* Filters */}
      <div className="rounded-2xl bg-[#0B1022]/90 border border-slate-800/90 p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <label className="flex-1 flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Kategorie
          </span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as CategoryId | 'alle')}
            className="h-10 rounded-xl bg-[#070B18] border border-slate-700/90 px-3 text-sm text-slate-100 focus:outline-none focus:border-[#00F5D4]"
          >
            <option value="alle">
              Alle Kategorien{totalPromptCount > 0 ? ` (${totalPromptCount})` : ''}
            </option>
            {PLAYABLE_CATEGORIES.map((catId) => (
              <option key={catId} value={catId}>
                {CATEGORY_LABELS[catId]}
                {counts[catId] ? ` (${counts[catId]})` : ''}
              </option>
            ))}
          </select>
        </label>

        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Schwierigkeit
          </span>
          <div className="inline-flex rounded-xl bg-[#070B18] border border-slate-800 p-1 gap-1">
            {DIFFICULTY_OPTIONS.map((opt) => {
              const active = difficulty === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDifficulty(opt.id)}
                  className={`px-3 h-8 rounded-lg text-xs font-bold transition-colors ${
                    active
                      ? 'bg-[#00F5D4] text-[#050814]'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Prompt Card */}
      <div className="rounded-3xl bg-[#0B1022]/92 border border-slate-800/90 p-5 sm:p-7 flex flex-col gap-5">
        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-[#00F5D4]" />
            <span>Frage wird geladen…</span>
          </div>
        ) : loadError || !prompt ? (
          <div className="py-10 flex flex-col items-center gap-3 text-center">
            <p className="text-sm text-rose-300">{loadError || 'Keine Frage verfügbar.'}</p>
            <button
              type="button"
              onClick={() => void loadPrompt(category, difficulty)}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-100"
            >
              Erneut versuchen
            </button>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex flex-col gap-1.5 min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <span className="font-semibold text-[#00F5D4]">{prompt.categoryLabel}</span>
                  <span>·</span>
                  <span>{DIFFICULTY_LABELS[prompt.difficulty]}</span>
                </div>
                <h2 className="font-display text-xl sm:text-3xl font-extrabold text-slate-50 leading-snug">
                  {prompt.promptText}
                </h2>
                {prompt.constraintHint && (
                  <p className="text-xs sm:text-sm text-slate-400">{prompt.constraintHint}</p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowExamples((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#070B18] border border-slate-700/80 hover:border-slate-600 text-xs font-semibold text-slate-200 transition-colors"
                >
                  {showExamples ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{showExamples ? 'Tipps verbergen' : 'Beispiele'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void loadPrompt(category, difficulty, prompt.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-100 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Nächste Frage</span>
                </button>
              </div>
            </div>

            {showExamples && (
              <div className="rounded-2xl bg-[#070B18] border border-slate-800 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="font-bold text-sky-300">Häufige Beispiele</span>
                  <p className="text-slate-300 mt-1">
                    {prompt.commonExamples.length > 0 ? prompt.commonExamples.join(', ') : '–'}
                  </p>
                </div>
                <div>
                  <span className="font-bold text-amber-300">Seltene Beispiele</span>
                  <p className="text-slate-300 mt-1">
                    {prompt.rareExamples.length > 0 ? prompt.rareExamples.join(', ') : '–'}
                  </p>
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1 neon-input-glow rounded-2xl">
                <input
                  ref={inputRef}
                  type="text"
                  value={wordInput}
                  onChange={(e) => {
                    setWordInput(e.target.value);
                    if (localHint) setLocalHint(null);
                  }}
                  placeholder="Passendes Wort eingeben…"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={60}
                  className="w-full h-12 sm:h-14 rounded-2xl bg-[#070B18] border border-slate-700/90 focus:border-[#00F5D4] px-4 text-base font-medium text-slate-50 placeholder:text-slate-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={submitting || !wordInput.trim()}
                className="h-12 sm:h-14 px-6 rounded-2xl bg-[#00F5D4] hover:bg-[#22ffe0] disabled:opacity-50 disabled:cursor-not-allowed text-[#050814] font-display font-extrabold text-sm sm:text-base inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>Prüfen</span>
              </button>
            </form>

            {/* Instant feedback */}
            {localHint ? (
              <div className="rounded-xl bg-rose-950/40 border border-rose-500/40 px-4 py-2.5 flex items-center gap-2 text-xs sm:text-sm text-rose-200">
                <X className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{localHint}</span>
              </div>
            ) : feedback ? (
              <div
                className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm ${
                  feedback.accepted
                    ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-100'
                    : 'bg-rose-950/40 border-rose-500/40 text-rose-100'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {feedback.accepted ? (
                    feedback.rarityTier === 'krillion' ? (
                      <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                    ) : (
                      <Check className="w-4 h-4 text-emerald-300 shrink-0" />
                    )
                  ) : (
                    <X className="w-4 h-4 text-rose-400 shrink-0" />
                  )}
                  <span className="font-bold">{feedback.word}</span>
                  {feedback.autoCorrectedFrom && (
                    <span className="text-slate-400 text-xs">
                      (korrigiert von „{feedback.autoCorrectedFrom}“)
                    </span>
                  )}
                  <span className="text-slate-300">– {feedback.reason}</span>
                  {feedback.suggestion && !feedback.accepted && (
                    <span className="text-amber-300 text-xs">Meintest du „{feedback.suggestion}“?</span>
                  )}
                </div>
                {feedback.accepted && (
                  <div className={`font-mono font-extrabold tabular-nums ${tierTextClass(feedback.rarityTier)}`}>
                    {RARITY_LABELS[feedback.rarityTier]} · +{(feedback.depthMeters ?? feedback.points * 10).toLocaleString('de-DE')} m
                  </div>
                )}
              </div>
            ) : null}

            {/* Accepted words for this prompt */}
            {entries.length > 0 && (
              <div className="pt-3 border-t border-slate-800/80 flex flex-col gap-2">
                <span className="text-xs font-semibold text-slate-400">
                  Gefunden bei dieser Frage ({entries.length}):
                </span>
                <div className="flex flex-wrap gap-2">
                  {entries.map((item) => (
                    <div
                      key={item.word}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#070B18] border border-slate-800 text-xs"
                    >
                      <span className="font-semibold text-slate-100">{item.word}</span>
                      <span className={`font-mono font-bold ${tierTextClass(item.tier)}`}>
                        +{item.points}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

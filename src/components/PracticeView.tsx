import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Play,
  RotateCcw,
  Search,
  SlidersHorizontal,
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

type DifficultyFilter = 'alle' | Difficulty;
type TimerOption = 0 | 10 | 15 | 20;

interface FoundWordEntry {
  key: string;
  word: string;
  points: number;
  depthMeters: number;
  tier: RarityTier;
}

const DIFFICULTY_LABELS: Record<DifficultyFilter, string> = {
  alle: 'Alle',
  leicht: 'Leicht',
  mittel: 'Mittel',
  schwer: 'Schwer',
};

const TIER_TEXT_COLOR: Record<RarityTier, string> = {
  krillion: 'text-amber-300',
  tiefsee: 'text-[#00F5D4]',
  schwarm: 'text-sky-300',
  plankton: 'text-slate-300',
  doppeltreffer: 'text-slate-400',
  ungueltig: 'text-[#FF2A85]',
};

function looseKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/\s+/g, ' ');
}

export const PracticeView: React.FC = () => {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [selectedCategory, setSelectedCategory] = useState<CategoryId | 'alle'>('alle');
  const [categorySearch, setCategorySearch] = useState('');
  const [difficulty, setDifficulty] = useState<DifficultyFilter>('alle');
  const [timerSec, setTimerSec] = useState<TimerOption>(0);

  const [prompt, setPrompt] = useState<PracticePromptPublic | null>(null);
  const [loadingPrompt, setLoadingPrompt] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [seenIds, setSeenIds] = useState<string[]>([]);

  const [wordInput, setWordInput] = useState('');
  const [checking, setChecking] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'ok' | 'err' | 'warn';
    text: string;
    detail?: string;
  } | null>(null);
  const [foundWords, setFoundWords] = useState<FoundWordEntry[]>([]);
  const [showExamples, setShowExamples] = useState(false);

  const [remainingMs, setRemainingMs] = useState(0);
  const timerEndsAtRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Local-only session counters (never sent to server or saved to account)
  const [totalFound, setTotalFound] = useState(0);
  const [promptsPlayed, setPromptsPlayed] = useState(0);
  const [bestWord, setBestWord] = useState<{ word: string; depthMeters: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(apiUrl('/api/practice?meta=1'), { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { counts?: Record<string, number> } | null) => {
        if (!cancelled && data?.counts) setCounts(data.counts);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const totalPromptCount = useMemo(
    () => PLAYABLE_CATEGORIES.reduce((sum, c) => sum + (counts[c] ?? 0), 0),
    [counts]
  );

  const filteredCategories = useMemo(() => {
    const q = categorySearch.trim().toLowerCase();
    if (!q) return PLAYABLE_CATEGORIES;
    return PLAYABLE_CATEGORIES.filter((c) => CATEGORY_LABELS[c].toLowerCase().includes(q));
  }, [categorySearch]);

  const startTimer = useCallback((seconds: TimerOption) => {
    if (seconds > 0) {
      timerEndsAtRef.current = Date.now() + seconds * 1000;
      setRemainingMs(seconds * 1000);
    } else {
      timerEndsAtRef.current = null;
      setRemainingMs(0);
    }
  }, []);

  useEffect(() => {
    if (!prompt || timerSec <= 0) return;
    const id = window.setInterval(() => {
      if (timerEndsAtRef.current === null) return;
      const left = Math.max(0, timerEndsAtRef.current - Date.now());
      setRemainingMs(left);
    }, 100);
    return () => window.clearInterval(id);
  }, [prompt, timerSec]);

  const fetchNextPrompt = useCallback(
    async (excludeOverride?: string[]) => {
      setLoadingPrompt(true);
      setLoadError(null);
      const params = new URLSearchParams();
      if (selectedCategory !== 'alle') params.set('category', selectedCategory);
      if (difficulty !== 'alle') params.set('difficulty', difficulty);
      const excl = (excludeOverride ?? seenIds).slice(-35);
      if (excl.length > 0) params.set('exclude', excl.join(','));

      try {
        const res = await fetch(apiUrl(`/api/practice?${params.toString()}`), {
          cache: 'no-store',
        });
        const data = (await res.json().catch(() => null)) as {
          prompt?: PracticePromptPublic;
          error?: string;
        } | null;
        if (!res.ok || !data?.prompt) {
          setLoadError(data?.error || 'Konnte keine Übungsfrage laden.');
          return;
        }
        setPrompt(data.prompt);
        setSeenIds((prev) => [...prev.slice(-39), data.prompt!.id]);
        setPromptsPlayed((n) => n + 1);
        setFoundWords([]);
        setFeedback(null);
        setShowExamples(false);
        setWordInput('');
        startTimer(timerSec);
        window.setTimeout(() => inputRef.current?.focus(), 40);
      } catch {
        setLoadError('Server nicht erreichbar.');
      } finally {
        setLoadingPrompt(false);
      }
    },
    [difficulty, seenIds, selectedCategory, startTimer, timerSec]
  );

  const handleSubmitWord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt || checking) return;
    const raw = wordInput.trim();
    if (!raw) return;

    const key = looseKey(raw);
    if (foundWords.some((w) => w.key === key)) {
      setFeedback({ kind: 'warn', text: `„${raw}“ hast du bei dieser Frage schon gefunden.` });
      setWordInput('');
      return;
    }

    setChecking(true);
    try {
      const res = await fetch(apiUrl('/api/practice'), {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          promptId: prompt.id,
          word: raw,
          difficulty: difficulty === 'alle' ? prompt.difficulty : difficulty,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        result?: WordValidationResult;
        error?: string;
      } | null;

      if (!res.ok || !data?.result) {
        setFeedback({ kind: 'err', text: data?.error || 'Prüfung fehlgeschlagen.' });
        return;
      }

      const r = data.result;
      if (!r.accepted) {
        soundFX.playRejected();
        setFeedback({
          kind: 'err',
          text: r.reason || `„${raw}“ passt nicht zur Aufgabe.`,
          detail: r.suggestion ? `Meintest du „${r.suggestion}“?` : undefined,
        });
        return;
      }

      const normKey = looseKey(r.normalizedWord || r.word);
      if (foundWords.some((w) => w.key === normKey)) {
        setFeedback({
          kind: 'warn',
          text: `„${r.normalizedWord}“ hast du bei dieser Frage schon gefunden.`,
        });
        setWordInput('');
        return;
      }

      const entry: FoundWordEntry = {
        key: normKey,
        word: r.normalizedWord || r.word,
        points: r.points,
        depthMeters: r.depthMeters,
        tier: r.rarityTier,
      };
      setFoundWords((prev) => [entry, ...prev]);
      setTotalFound((n) => n + 1);
      setBestWord((prev) =>
        !prev || entry.depthMeters > prev.depthMeters
          ? { word: entry.word, depthMeters: entry.depthMeters }
          : prev
      );
      setWordInput('');
      if (timerSec > 0) startTimer(timerSec);

      if (r.rarityTier === 'krillion') soundFX.playKrillion();
      else soundFX.playAccepted();

      setFeedback({
        kind: 'ok',
        text: r.autoCorrectedFrom
          ? `${r.autoCorrectedFrom} → ${entry.word} · +${entry.depthMeters} m`
          : `${entry.word} · +${entry.depthMeters} m`,
        detail: RARITY_LABELS[r.rarityTier],
      });
    } catch {
      setFeedback({ kind: 'err', text: 'Server nicht erreichbar.' });
    } finally {
      setChecking(false);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  };

  const timerPct = timerSec > 0 ? Math.max(0, Math.min(100, (remainingMs / (timerSec * 1000)) * 100)) : 0;
  const timerExpired = timerSec > 0 && remainingMs <= 0 && Boolean(prompt);

  // ==================== SETUP VIEW ====================
  if (!prompt) {
    return (
      <div className="max-w-5xl mx-auto w-full flex flex-col gap-6">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-50">
            Übungsmodus
          </h1>
          <p className="text-sm text-slate-400">
            Trainiere allein beliebige Kategorien und finde seltene Begriffe. Ohne XP, ohne Quests,
            ohne Auszeichnungen und ohne Einfluss auf deine Statistik.
          </p>
        </div>

        <div className="bg-[#0B1022] border border-slate-800 rounded-2xl p-6 flex flex-col gap-6">
          {/* Difficulty & Timer */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-slate-300">Schwierigkeit</span>
              <div className="grid grid-cols-4 gap-1 p-1 bg-[#070B18] border border-slate-800 rounded-xl">
                {(['alle', 'leicht', 'mittel', 'schwer'] as DifficultyFilter[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDifficulty(d)}
                    className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                      difficulty === d
                        ? 'bg-[#00F5D4]/20 text-[#00F5D4]'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {DIFFICULTY_LABELS[d]}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-slate-300">
                Optionaler Timer pro Wort
              </span>
              <div className="grid grid-cols-4 gap-1 p-1 bg-[#070B18] border border-slate-800 rounded-xl">
                {([0, 10, 15, 20] as TimerOption[]).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setTimerSec(sec)}
                    className={`py-2 rounded-lg text-xs font-bold font-mono tabular-nums transition-colors ${
                      timerSec === sec
                        ? 'bg-[#00F5D4]/20 text-[#00F5D4]'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {sec === 0 ? 'Ohne' : `${sec} s`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Category Picker */}
          <div className="flex flex-col gap-3 pt-4 border-t border-slate-800/80">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <span className="text-xs font-semibold text-slate-300">
                Kategorie wählen ({PLAYABLE_CATEGORIES.length} Themen)
              </span>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={categorySearch}
                  onChange={(e) => setCategorySearch(e.target.value)}
                  placeholder="Kategorie filtern..."
                  className="w-full rounded-xl bg-[#070B18] border border-slate-700 pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#00F5D4]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 max-h-72 overflow-y-auto pr-1">
              {!categorySearch.trim() && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory('alle')}
                  className={`rounded-xl border px-3 py-2.5 text-left flex items-center justify-between gap-2 transition-colors ${
                    selectedCategory === 'alle'
                      ? 'bg-[#0C1D2E] border-[#00F5D4] text-slate-50'
                      : 'bg-[#070B18] border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <span className="text-xs font-bold truncate">Alle Kategorien</span>
                  {totalPromptCount > 0 && (
                    <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                      {totalPromptCount}
                    </span>
                  )}
                </button>
              )}
              {filteredCategories.map((cat) => {
                const active = selectedCategory === cat;
                const count = counts[cat];
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`rounded-xl border px-3 py-2.5 text-left flex items-center justify-between gap-2 transition-colors ${
                      active
                        ? 'bg-[#0C1D2E] border-[#00F5D4] text-slate-50'
                        : 'bg-[#070B18] border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <span className="text-xs font-semibold truncate">{CATEGORY_LABELS[cat]}</span>
                    {typeof count === 'number' && (
                      <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {loadError && <p className="text-xs font-semibold text-[#FF2A85]">{loadError}</p>}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <span className="text-xs text-slate-500">
              Auswahl:{' '}
              <strong className="text-slate-200 font-semibold">
                {selectedCategory === 'alle' ? 'Alle Kategorien' : CATEGORY_LABELS[selectedCategory]}
              </strong>
              {' · '}
              {DIFFICULTY_LABELS[difficulty]}
              {' · '}
              {timerSec === 0 ? 'Ohne Zeitdruck' : `${timerSec} s Timer`}
            </span>
            <button
              type="button"
              disabled={loadingPrompt}
              onClick={() => void fetchNextPrompt([])}
              className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#00F5D4] to-cyan-400 hover:brightness-110 disabled:opacity-60 text-slate-950 font-extrabold text-sm inline-flex items-center gap-2 transition-all shadow-lg shadow-cyan-500/20"
            >
              {loadingPrompt ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Play className="w-4 h-4 fill-slate-950" />
              )}
              <span>Übung starten</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ==================== ACTIVE TRAINING VIEW ====================
  return (
    <div className="max-w-4xl mx-auto w-full flex flex-col gap-5">
      {/* Top Meta Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <div className="text-xs text-slate-400">
            Übungsmodus · Keine XP, keine Quests, keine Auszeichnungen und keine Statistik
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <span>
              Gefunden: <strong className="text-[#00F5D4]">{totalFound}</strong>
            </span>
            <span className="text-slate-700">·</span>
            <span>
              Fragen: <strong className="text-slate-100">{promptsPlayed}</strong>
            </span>
            {bestWord && (
              <>
                <span className="text-slate-700">·</span>
                <span>
                  Bestes Wort:{' '}
                  <strong className="text-amber-300">
                    {bestWord.word} ({bestWord.depthMeters} m)
                  </strong>
                </span>
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setPrompt(null);
            setSeenIds([]);
            timerEndsAtRef.current = null;
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1022] border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-200 transition-colors"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Einstellungen</span>
        </button>
      </div>

      {/* Prompt Card */}
      <section className="bg-[#0B1022] border border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <span>
            <strong className="text-[#00F5D4] font-semibold">{prompt.categoryLabel}</strong>
            {' · '}
            {DIFFICULTY_LABELS[prompt.difficulty]}
          </span>
          {timerSec > 0 && (
            <span
              className={`inline-flex items-center gap-1 font-mono tabular-nums font-bold ${
                timerExpired
                  ? 'text-[#FF2A85]'
                  : remainingMs <= 3000
                    ? 'text-amber-300'
                    : 'text-slate-200'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              {(remainingMs / 1000).toFixed(1)} s
            </span>
          )}
        </div>

        {timerSec > 0 && (
          <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full transition-[width] duration-100 ${
                timerExpired
                  ? 'bg-[#FF2A85]'
                  : remainingMs <= 3000
                    ? 'bg-amber-300'
                    : 'bg-[#00F5D4]'
              }`}
              style={{ width: `${timerPct}%` }}
            />
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-50 text-balance">
            {prompt.promptText}
          </h1>
          {prompt.constraintHint && (
            <p className="text-sm text-slate-400">{prompt.constraintHint}</p>
          )}
        </div>

        {timerExpired && (
          <p className="text-xs font-semibold text-amber-300">
            Zeit abgelaufen – du kannst trotzdem weitersuchen oder zur nächsten Frage wechseln.
          </p>
        )}

        {/* Word Input */}
        <form onSubmit={(e) => void handleSubmitWord(e)} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1 min-w-0 neon-input-glow rounded-xl">
            <input
              ref={inputRef}
              type="text"
              maxLength={60}
              value={wordInput}
              onChange={(e) => setWordInput(e.target.value)}
              placeholder="Wort eingeben und Enter drücken..."
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              className="w-full rounded-xl bg-[#070B18] border border-slate-700 px-4 py-3.5 text-base font-semibold text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-[#00F5D4]"
            />
          </div>
          <button
            type="submit"
            disabled={checking || !wordInput.trim()}
            className="px-6 py-3.5 rounded-xl bg-[#00F5D4] hover:bg-cyan-300 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-2 transition-colors shrink-0"
          >
            {checking ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Check className="w-4 h-4" strokeWidth={2.75} />
            )}
            <span>Prüfen</span>
          </button>
        </form>

        {/* Feedback */}
        <div className="min-h-[22px] text-xs font-semibold flex items-center gap-2">
          {feedback && (
            <>
              {feedback.kind === 'ok' ? (
                <Check className="w-4 h-4 text-[#00F5D4] shrink-0" />
              ) : (
                <X
                  className={`w-4 h-4 shrink-0 ${
                    feedback.kind === 'warn' ? 'text-amber-300' : 'text-[#FF2A85]'
                  }`}
                />
              )}
              <span
                className={
                  feedback.kind === 'ok'
                    ? 'text-[#00F5D4]'
                    : feedback.kind === 'warn'
                      ? 'text-amber-300'
                      : 'text-[#FF2A85]'
                }
              >
                {feedback.text}
              </span>
              {feedback.detail && <span className="text-slate-400">· {feedback.detail}</span>}
            </>
          )}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-4 border-t border-slate-800/80">
          <div className="flex flex-wrap items-center gap-2">
            {(prompt.commonExamples.length > 0 || prompt.rareExamples.length > 0) && (
              <button
                type="button"
                onClick={() => setShowExamples((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition-colors"
              >
                {showExamples ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{showExamples ? 'Beispiele ausblenden' : 'Beispiele zeigen'}</span>
              </button>
            )}
            {timerSec > 0 && (
              <button
                type="button"
                onClick={() => {
                  startTimer(timerSec);
                  inputRef.current?.focus();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#070B18] border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-300 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Timer neu</span>
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={loadingPrompt}
            onClick={() => void fetchNextPrompt()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-xs font-bold text-slate-100 transition-colors"
          >
            {loadingPrompt ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <>
                <span>Nächste Frage</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>

        {/* Examples Reveal */}
        {showExamples && (
          <div className="rounded-xl bg-[#070B18] border border-slate-800 p-4 flex flex-col gap-2 text-xs">
            {prompt.commonExamples.length > 0 && (
              <div>
                <span className="text-slate-500 font-semibold">Bekannt: </span>
                <span className="text-slate-200">{prompt.commonExamples.join(' · ')}</span>
              </div>
            )}
            {prompt.rareExamples.length > 0 && (
              <div>
                <span className="text-amber-300/90 font-semibold">Selten: </span>
                <span className="text-slate-100">{prompt.rareExamples.join(' · ')}</span>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Found Words For Current Prompt */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between text-xs">
          <h2 className="font-bold text-slate-200">Gefundene Wörter ({foundWords.length})</h2>
          <span className="text-slate-500">Nur für diese Übungsfrage · wird nicht gespeichert</span>
        </div>
        {foundWords.length === 0 ? (
          <p className="text-xs text-slate-500 py-2">
            Noch keine Treffer – tippe oben dein erstes Wort ein.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {foundWords.map((item) => (
              <div
                key={item.key}
                className="rounded-xl bg-[#0B1022] border border-slate-800/90 px-3.5 py-2.5 flex items-center justify-between gap-2"
              >
                <span className="text-sm font-bold text-slate-100 truncate">{item.word}</span>
                <span
                  className={`text-xs font-mono tabular-nums font-bold shrink-0 ${TIER_TEXT_COLOR[item.tier]}`}
                >
                  {RARITY_LABELS[item.tier]} · {item.depthMeters} m
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

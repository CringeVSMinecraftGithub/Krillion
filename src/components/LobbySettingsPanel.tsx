import React, { useEffect, useState } from 'react';
import { BookmarkPlus, Check, Heart, Plus, SlidersHorizontal, Trash2, X } from 'lucide-react';
import {
  CATEGORY_LABELS,
  type CategoryId,
  type Difficulty,
  type PromptOrder,
  type RoomSettings,
  type SavedPresetRecord,
  type UmlautPolicy,
  type WordComplexity,
} from '../shared/types.ts';

interface LobbySettingsPanelProps {
  settings: RoomSettings;
  onUpdateSettings: (patch: Partial<RoomSettings>) => void;
  onNotify: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}

const ALL_CATEGORIES: CategoryId[] = [
  'tiere',
  'geografie',
  'essen',
  'alltag',
  'berufe',
  'kultur',
  'sport',
  'wissenschaft',
  'buchstaben',
  'komposita',
];

const TURN_SEC_OPTIONS = [5, 8, 10, 12, 15, 20];
const LIVES_OPTIONS = [1, 2, 3, 4, 5];
const ROUND_OPTIONS = [5, 10, 15, 20];
const TURNS_PER_PROMPT_OPTIONS = [4, 6, 8, 12];

export const LobbySettingsPanel: React.FC<LobbySettingsPanelProps> = ({
  settings,
  onUpdateSettings,
  onNotify,
}) => {
  const [customWordsText, setCustomWordsText] = useState(settings.customWords.join(', '));
  const [customPromptsText, setCustomPromptsText] = useState(settings.customPrompts.join('\n'));
  const [presets, setPresets] = useState<SavedPresetRecord[]>([]);
  const [presetName, setPresetName] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);

  useEffect(() => {
    setCustomWordsText(settings.customWords.join(', '));
  }, [settings.customWords]);

  useEffect(() => {
    setCustomPromptsText(settings.customPrompts.join('\n'));
  }, [settings.customPrompts]);

  useEffect(() => {
    fetch('/api/presets')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.presets)) setPresets(d.presets);
      })
      .catch(() => {});
  }, []);

  const toggleCategory = (cat: CategoryId) => {
    const isEnabled =
      settings.enabledCategories.includes(cat) && !settings.excludedCategories.includes(cat);

    if (isEnabled) {
      const remaining = settings.enabledCategories.filter(
        (c) => c !== cat && !settings.excludedCategories.includes(c)
      );
      if (remaining.length === 0 && settings.customPrompts.length === 0) {
        onNotify('Mindestens 1 Kategorie aktiv lassen.', 'warning');
        return;
      }
      onUpdateSettings({
        enabledCategories: settings.enabledCategories.filter((c) => c !== cat),
        excludedCategories: [...new Set([...settings.excludedCategories, cat])],
      });
    } else {
      onUpdateSettings({
        enabledCategories: [...new Set([...settings.enabledCategories, cat])],
        excludedCategories: settings.excludedCategories.filter((c) => c !== cat),
      });
    }
  };

  const applyCustomLists = () => {
    const words = customWordsText
      .split(/[,;\n]+/)
      .map((w) => w.trim())
      .filter((w) => w.length >= 2);
    const prompts = customPromptsText
      .split(/\n+/)
      .map((p) => p.trim())
      .filter((p) => p.length >= 4);

    onUpdateSettings({ customWords: words, customPrompts: prompts });
    onNotify(`${words.length} Wörter & ${prompts.length} Aufgaben aktiv.`, 'success');
  };

  const handleSavePreset = async () => {
    const clean = presetName.trim();
    if (!clean) return;
    try {
      const res = await fetch('/api/presets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: clean, settings }),
      });
      const data = await res.json();
      if (data.preset) {
        setPresets((prev) => [data.preset, ...prev]);
        setPresetName('');
        onNotify(`Vorlage „${clean}“ gespeichert.`, 'success');
      }
    } catch {
      onNotify('Speichern fehlgeschlagen.', 'error');
    }
  };

  const handleDeletePreset = async (id: number) => {
    try {
      await fetch(`/api/presets/${id}`, { method: 'DELETE' });
      setPresets((prev) => prev.filter((p) => p.id !== id));
    } catch {}
  };

  return (
    <div className="bg-[#0B1022]/90 border border-cyan-500/25 rounded-2xl p-5 flex flex-col gap-5">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800/80">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-[#00F5D4]" />
          <h2 className="text-base font-bold text-slate-50">Host-Einstellungen</h2>
        </div>
        <span className="text-xs text-slate-400">Nur für dich sichtbar</span>
      </div>

      {/* Core Game Controls */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Turn Duration */}
        <div className="flex flex-col gap-2">
          <label className="text-xs font-semibold text-slate-300">Zeit pro Zug</label>
          <div className="grid grid-cols-6 gap-1.5">
            {TURN_SEC_OPTIONS.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => onUpdateSettings({ turnDurationSec: sec, roundDurationSec: sec })}
                className={`py-2 rounded-lg text-xs font-mono tabular-nums font-bold border transition-all ${
                  settings.turnDurationSec === sec
                    ? 'bg-[#00F5D4]/20 text-[#00F5D4] border-[#00F5D4]/60'
                    : 'bg-[#070B18] text-slate-400 border-slate-800 hover:text-slate-100'
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>
        </div>

        {/* Starting Lives */}
        <div className="flex flex-col gap-2">
          <label className="text-xs font-semibold text-slate-300">Leben pro Spieler</label>
          <div className="grid grid-cols-5 gap-1.5">
            {LIVES_OPTIONS.map((lives) => (
              <button
                key={lives}
                type="button"
                onClick={() => onUpdateSettings({ startingLives: lives })}
                className={`py-2 rounded-lg text-xs font-mono tabular-nums font-bold border transition-all flex items-center justify-center gap-1 ${
                  settings.startingLives === lives
                    ? 'bg-[#FF2A85]/20 text-[#FF2A85] border-[#FF2A85]/60'
                    : 'bg-[#070B18] text-slate-400 border-slate-800 hover:text-slate-100'
                }`}
              >
                <span>{lives}</span>
                <Heart className="w-3 h-3 fill-current" />
              </button>
            ))}
          </div>
        </div>

        {/* Difficulty */}
        <div className="flex flex-col gap-2">
          <label className="text-xs font-semibold text-slate-300">Schwierigkeit</label>
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#070B18] rounded-lg border border-slate-800">
            {(['leicht', 'mittel', 'schwer'] as Difficulty[]).map((diff) => (
              <button
                key={diff}
                type="button"
                onClick={() => onUpdateSettings({ difficulty: diff })}
                className={`py-1.5 rounded-md text-xs font-semibold capitalize transition-all ${
                  settings.difficulty === diff
                    ? 'bg-[#00F5D4]/20 text-[#00F5D4] border border-[#00F5D4]/40'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {diff}
              </button>
            ))}
          </div>
        </div>

        {/* Visibility */}
        <div className="flex flex-col gap-2">
          <label className="text-xs font-semibold text-slate-300">Sichtbarkeit</label>
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#070B18] rounded-lg border border-slate-800">
            <button
              type="button"
              onClick={() => onUpdateSettings({ isPublic: false })}
              className={`py-1.5 rounded-md text-xs font-semibold transition-all ${
                !settings.isPublic
                  ? 'bg-[#00F5D4]/20 text-[#00F5D4] border border-[#00F5D4]/40'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Privat (Code)
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ isPublic: true })}
              className={`py-1.5 rounded-md text-xs font-semibold transition-all ${
                settings.isPublic
                  ? 'bg-[#00F5D4]/20 text-[#00F5D4] border border-[#00F5D4]/40'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Öffentlich
            </button>
          </div>
        </div>

        {/* Max Players */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">Max. Spieler</span>
            <span className="font-mono tabular-nums text-[#00F5D4] font-bold">
              {settings.maxPlayers}
            </span>
          </div>
          <input
            type="range"
            min={2}
            max={12}
            value={settings.maxPlayers}
            onChange={(e) => onUpdateSettings({ maxPlayers: Number(e.target.value) })}
            className="w-full accent-[#00F5D4] cursor-pointer"
          />
        </div>

        {/* Max Prompts / Turns */}
        <div className="flex flex-col gap-2">
          <label className="text-xs font-semibold text-slate-300">Aufgabenwechsel nach</label>
          <div className="grid grid-cols-4 gap-1.5">
            {TURNS_PER_PROMPT_OPTIONS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => onUpdateSettings({ turnsPerPrompt: t })}
                className={`py-1.5 rounded-lg text-xs font-mono tabular-nums font-bold border transition-all ${
                  settings.turnsPerPrompt === t
                    ? 'bg-[#00F5D4]/20 text-[#00F5D4] border-[#00F5D4]/50'
                    : 'bg-[#070B18] text-slate-400 border-slate-800 hover:text-slate-100'
                }`}
              >
                {t} Zügen
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Collapsible Advanced Settings */}
      <div className="pt-2 border-t border-slate-800/80 flex flex-col gap-4">
        <button
          type="button"
          onClick={() => setShowAdvanced((s) => !s)}
          className="text-xs font-semibold text-[#00F5D4] hover:text-cyan-200 self-start transition-colors"
        >
          {showAdvanced ? 'Erweiterte Regeln ausblenden ▲' : 'Erweiterte Wortregeln, Kategorien & eigene Listen ▼'}
        </button>

        {showAdvanced && (
          <div className="flex flex-col gap-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Total Rounds */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold text-slate-300">Max. Runden</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {ROUND_OPTIONS.map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => onUpdateSettings({ totalRounds: cnt })}
                      className={`py-1.5 rounded-lg text-xs font-mono tabular-nums font-bold border ${
                        settings.totalRounds === cnt
                          ? 'bg-[#00F5D4]/20 text-[#00F5D4] border-[#00F5D4]/50'
                          : 'bg-[#070B18] text-slate-400 border-slate-800'
                      }`}
                    >
                      {cnt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Word Complexity */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold text-slate-300">Punkte-Balance</label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-[#070B18] rounded-lg border border-slate-800">
                  {(
                    [
                      { id: 'einfach', label: 'Mild' },
                      { id: 'ausgewogen', label: 'Normal' },
                      { id: 'anspruchsvoll', label: 'Streng' },
                    ] as { id: WordComplexity; label: string }[]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onUpdateSettings({ wordComplexity: item.id })}
                      className={`py-1.5 rounded-md text-xs font-medium ${
                        settings.wordComplexity === item.id
                          ? 'bg-[#00F5D4]/20 text-[#00F5D4]'
                          : 'text-slate-400'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Umlauts */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold text-slate-300">Umlaute & ß</label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-[#070B18] rounded-lg border border-slate-800">
                  {(
                    [
                      { id: 'erlaubt', label: 'Erlaubt' },
                      { id: 'verboten', label: 'Ohne' },
                      { id: 'erforderlich', label: 'Pflicht' },
                    ] as { id: UmlautPolicy; label: string }[]
                  ).map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => onUpdateSettings({ umlautPolicy: u.id })}
                      className={`py-1.5 rounded-md text-xs font-medium ${
                        settings.umlautPolicy === u.id
                          ? 'bg-[#00F5D4]/20 text-[#00F5D4]'
                          : 'text-slate-400'
                      }`}
                    >
                      {u.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Prompt Order */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold text-slate-300">Reihenfolge</label>
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#070B18] rounded-lg border border-slate-800">
                  {(
                    [
                      { id: 'zufaellig', label: 'Zufällig' },
                      { id: 'thematisch', label: 'Thematisch' },
                    ] as { id: PromptOrder; label: string }[]
                  ).map((po) => (
                    <button
                      key={po.id}
                      type="button"
                      onClick={() => onUpdateSettings({ promptOrder: po.id })}
                      className={`py-1.5 rounded-md text-xs font-medium ${
                        settings.promptOrder === po.id
                          ? 'bg-[#00F5D4]/20 text-[#00F5D4]'
                          : 'text-slate-400'
                      }`}
                    >
                      {po.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Word length */}
              <div className="flex flex-col gap-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">Min. Länge</span>
                  <span className="font-mono text-[#00F5D4]">{settings.minWordLength}</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={12}
                  value={settings.minWordLength}
                  onChange={(e) => onUpdateSettings({ minWordLength: Number(e.target.value) })}
                  className="w-full accent-[#00F5D4]"
                />
              </div>
              <div className="flex flex-col gap-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">Max. Länge</span>
                  <span className="font-mono text-[#00F5D4]">{settings.maxWordLength}</span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={35}
                  value={settings.maxWordLength}
                  onChange={(e) => onUpdateSettings({ maxWordLength: Number(e.target.value) })}
                  className="w-full accent-[#00F5D4]"
                />
              </div>
            </div>

            {/* Categories */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-slate-300">Kategorien</span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {ALL_CATEGORIES.map((cat) => {
                  const active =
                    settings.enabledCategories.includes(cat) &&
                    !settings.excludedCategories.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleCategory(cat)}
                      className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border transition-colors text-left ${
                        active
                          ? 'bg-[#00F5D4]/10 text-cyan-200 border-[#00F5D4]/35'
                          : 'bg-[#070B18] text-slate-500 border-slate-800 line-through'
                      }`}
                    >
                      <span className="truncate">{CATEGORY_LABELS[cat]}</span>
                      {active ? (
                        <Check className="w-3 h-3 text-[#00F5D4] shrink-0" />
                      ) : (
                        <X className="w-3 h-3 text-slate-600 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Words / Prompts */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <textarea
                rows={2}
                value={customWordsText}
                onChange={(e) => setCustomWordsText(e.target.value)}
                placeholder="Eigene Wörter (kommagetrennt)..."
                className="w-full rounded-lg bg-[#070B18] border border-slate-800 px-3 py-2 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-[#00F5D4]"
              />
              <textarea
                rows={2}
                value={customPromptsText}
                onChange={(e) => setCustomPromptsText(e.target.value)}
                placeholder="Eigene Aufgaben (1 pro Zeile)..."
                className="w-full rounded-lg bg-[#070B18] border border-slate-800 px-3 py-2 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-[#00F5D4]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={applyCustomLists}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-100"
              >
                <Plus className="w-3.5 h-3.5 text-[#00F5D4]" />
                <span>Listen übernehmen</span>
              </button>

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  placeholder="Vorlage..."
                  className="w-28 px-2.5 py-1.5 rounded-lg bg-[#070B18] border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-[#00F5D4]"
                />
                <button
                  type="button"
                  onClick={handleSavePreset}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
                >
                  <BookmarkPlus className="w-3.5 h-3.5 text-[#00F5D4]" />
                  <span>Speichern</span>
                </button>
              </div>
            </div>

            {presets.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {presets.map((pr) => (
                  <div
                    key={pr.id}
                    className="inline-flex items-center gap-1.5 bg-[#070B18] border border-slate-800 rounded-lg px-2.5 py-1"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateSettings(pr.settings);
                        onNotify(`Vorlage „${pr.name}“ geladen.`, 'success');
                      }}
                      className="text-xs text-slate-200 hover:text-[#00F5D4]"
                    >
                      {pr.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeletePreset(pr.id)}
                      className="text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, Globe, RefreshCw, Search, Trophy, XCircle } from 'lucide-react';
import type {
  MatchHistoryRecord,
  PlayerStatsRecord,
  PublicRoomListing,
} from '../shared/types.ts';
import { apiUrl } from '../utils/api.ts';

interface PublicRoomsProps {
  playerName: string;
  onJoinRoom: (code: string, name: string) => void;
}

export const PublicRoomsView: React.FC<PublicRoomsProps> = ({ playerName, onJoinRoom }) => {
  const [rooms, setRooms] = useState<PublicRoomListing[]>([]);
  const [loading, setLoading] = useState(true);

  const loadRooms = async () => {
    setLoading(true);
    try {
      const res = await fetch(apiUrl('/api/rooms'), { cache: 'no-store' });
      const data = await res.json();
      setRooms(Array.isArray(data.rooms) ? data.rooms : []);
    } catch {
      setRooms([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRooms();
    const id = window.setInterval(loadRooms, 6000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="max-w-5xl mx-auto w-full flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-50">Öffentliche Räume</h1>
        <button
          type="button"
          onClick={loadRooms}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Aktualisieren</span>
        </button>
      </div>

      {rooms.length === 0 ? (
        <div className="bg-[#0B1022] border border-slate-800 rounded-2xl p-10 text-center flex flex-col items-center gap-2">
          <Globe className="w-7 h-7 text-slate-500" />
          <p className="text-sm text-slate-300">Keine offenen Räume aktiv.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {rooms.map((r) => (
            <div
              key={r.code}
              className="bg-[#0B1022] border border-slate-800 rounded-2xl p-5 flex items-center justify-between gap-4"
            >
              <div className="flex flex-col gap-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-base text-[#00F5D4]">{r.code}</span>
                  <span className="text-xs text-slate-400 truncate">· {r.hostName}</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-400 tabular-nums">
                  <span>
                    {r.playerCount}/{r.maxPlayers} Spieler
                  </span>
                  <span>·</span>
                  <span className="capitalize">{r.difficulty}</span>
                  <span>·</span>
                  <span>{r.roundDurationSec}s Zug</span>
                </div>
              </div>

              <button
                type="button"
                disabled={r.playerCount >= r.maxPlayers}
                onClick={() => onJoinRoom(r.code, playerName || 'Spieler')}
                className="px-4 py-2 rounded-xl bg-[#00F5D4] hover:bg-cyan-300 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-bold text-xs shrink-0"
              >
                {r.playerCount >= r.maxPlayers ? 'Voll' : 'Beitreten'}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const LeaderboardView: React.FC<{ playerToken: string }> = ({ playerToken }) => {
  const [players, setPlayers] = useState<PlayerStatsRecord[]>([]);
  const [matches, setMatches] = useState<MatchHistoryRecord[]>([]);
  const [myStats, setMyStats] = useState<PlayerStatsRecord | null>(null);

  useEffect(() => {
    Promise.all([
      fetch(apiUrl('/api/leaderboard')).then((r) => r.json()),
      fetch(apiUrl(`/api/stats/${encodeURIComponent(playerToken)}`)).then((r) => r.json()),
    ])
      .then(([lb, me]) => {
        setPlayers(Array.isArray(lb.players) ? lb.players : []);
        setMatches(Array.isArray(lb.recentMatches) ? lb.recentMatches : []);
        setMyStats(me.stats ?? null);
      })
      .catch(() => {});
  }, [playerToken]);

  return (
    <div className="max-w-5xl mx-auto w-full flex flex-col gap-6">
      <h1 className="text-2xl font-bold text-slate-50">Rekorde & Bestenliste</h1>

      {myStats && (
        <div className="bg-[#0B1022] border border-slate-800 rounded-2xl p-5 grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <div className="text-xs text-slate-400">Bestwert</div>
            <div className="text-xl font-mono tabular-nums font-bold text-[#00F5D4] mt-1">
              {(myStats.bestMatchScore * 10).toLocaleString('de-DE')} m
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Wörter</div>
            <div className="text-xl font-mono tabular-nums font-bold text-slate-100 mt-1">
              {myStats.correctWords}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Krillion-Treffer</div>
            <div className="text-xl font-mono tabular-nums font-bold text-amber-300 mt-1">
              {myStats.krillionHits}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Top-Wort</div>
            <div className="text-base font-semibold text-slate-100 mt-1 truncate">
              {myStats.bestSingleWord || '—'}
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-[#0B1022] border border-slate-800 rounded-2xl p-5 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-300" />
            <h2 className="text-base font-bold text-slate-100">Top-Spieler</h2>
          </div>

          {players.length === 0 ? (
            <p className="text-sm text-slate-400 py-3">Noch keine Partien gespeichert.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-xs text-slate-400">
                    <th className="py-2 pr-3">#</th>
                    <th className="py-2 pr-3">Name</th>
                    <th className="py-2 pr-3 text-right">Rekord</th>
                    <th className="py-2 pr-3 text-right">Wörter</th>
                    <th className="py-2">Top-Wort</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {players.map((p, idx) => (
                    <tr key={p.playerKey}>
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 pr-3 font-semibold text-slate-100">{p.playerName}</td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#00F5D4]">
                        {(p.bestMatchScore * 10).toLocaleString('de-DE')} m
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-300">
                        {p.correctWords}
                      </td>
                      <td className="py-2.5 text-slate-200">{p.bestSingleWord || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-[#0B1022] border border-slate-800 rounded-2xl p-5 flex flex-col gap-3">
          <h2 className="text-base font-bold text-slate-100">Letzte Matches</h2>
          {matches.length === 0 ? (
            <p className="text-sm text-slate-400 py-3">Noch keine Matches.</p>
          ) : (
            <div className="flex flex-col divide-y divide-slate-800/70">
              {matches.map((m) => (
                <div key={m.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-semibold text-slate-100 text-sm">{m.winnerName}</div>
                    <div className="text-slate-400">
                      {m.roomCode} · {m.playerCount} Spieler
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums text-[#00F5D4] font-bold">
                    {m.winnerDepth.toLocaleString('de-DE')} m
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const SpellcheckLabView: React.FC = () => {
  const [testWord, setTestWord] = useState('Tiefseeanglerfisch');
  const [result, setResult] = useState<{
    isValidWord: boolean;
    compoundParts?: string[];
    estimatedBaseRarity: number;
    explanation: string;
    suggestions: string[];
  } | null>(null);

  const checkWord = async (wordToCheck: string) => {
    try {
      const res = await fetch(apiUrl('/api/spellcheck-preview'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ word: wordToCheck }),
      });
      const data = await res.json();
      setResult(data.analysis ?? null);
    } catch {
      setResult(null);
    }
  };

  useEffect(() => {
    checkWord('Tiefseeanglerfisch');
  }, []);

  return (
    <div className="max-w-2xl mx-auto w-full flex flex-col gap-5">
      <h1 className="text-2xl font-bold text-slate-50">Wörtertest</h1>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          checkWord(testWord);
        }}
        className="bg-[#0B1022] border border-slate-800 rounded-2xl p-5 flex flex-col gap-4"
      >
        <div className="flex gap-2">
          <input
            type="text"
            value={testWord}
            onChange={(e) => setTestWord(e.target.value)}
            placeholder="Deutsches Wort prüfen..."
            className="flex-1 min-w-0 rounded-xl bg-[#070B18] border border-slate-700 px-4 py-3 text-sm text-slate-100 focus:outline-none focus:border-[#00F5D4]"
          />
          <button
            type="submit"
            className="px-4 py-3 rounded-xl bg-[#00F5D4] hover:bg-cyan-300 text-slate-950 font-bold text-sm inline-flex items-center gap-2 shrink-0"
          >
            <Search className="w-4 h-4" />
            <span>Prüfen</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          {['Quastenflosser', 'Tiefseeanglerfisch', 'Straße', 'Strasse', 'haus', 'Xyzblub'].map(
            (sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setTestWord(sample);
                  checkWord(sample);
                }}
                className="px-2.5 py-1 rounded-lg bg-[#070B18] border border-slate-800 text-slate-300 hover:border-[#00F5D4]/50"
              >
                {sample}
              </button>
            )
          )}
        </div>

        {result && (
          <div
            className={`rounded-xl border p-4 flex flex-col gap-1.5 ${
              result.isValidWord
                ? 'bg-[#00F5D4]/10 border-[#00F5D4]/35 text-cyan-100'
                : 'bg-[#FF2A85]/10 border-[#FF2A85]/35 text-rose-100'
            }`}
          >
            <div className="flex items-center justify-between gap-2 font-bold">
              <div className="flex items-center gap-2">
                {result.isValidWord ? (
                  <CheckCircle2 className="w-5 h-5 text-[#00F5D4]" />
                ) : (
                  <XCircle className="w-5 h-5 text-[#FF2A85]" />
                )}
                <span>{result.isValidWord ? 'Gültig' : 'Ungültig'}</span>
              </div>
              {result.isValidWord && (
                <span className="text-xs font-mono text-[#00F5D4]">
                  Rarität: {result.estimatedBaseRarity} Pkt
                </span>
              )}
            </div>
            <p className="text-xs opacity-90">{result.explanation}</p>
            {result.compoundParts && result.compoundParts.length > 0 && (
              <p className="text-xs text-[#00F5D4]">
                Kompositum: {result.compoundParts.join(' + ')}
              </p>
            )}
          </div>
        )}
      </form>
    </div>
  );
};

export const RulesView: React.FC = () => {
  const [section, setSection] = useState<'rules' | 'spellcheck'>('rules');

  return (
    <div className="max-w-2xl mx-auto w-full flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-[#00F5D4]" />
          <h1 className="text-2xl font-bold text-slate-50">
            {section === 'rules' ? 'Spielregeln' : 'Wörtertest'}
          </h1>
        </div>
        <div className="inline-flex gap-1 p-1 bg-[#0B1022] border border-slate-800 rounded-xl text-xs font-semibold">
          <button
            type="button"
            onClick={() => setSection('rules')}
            className={`px-3 py-1.5 rounded-lg transition-colors ${
              section === 'rules'
                ? 'bg-[#00F5D4]/20 text-[#00F5D4]'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Regeln
          </button>
          <button
            type="button"
            onClick={() => setSection('spellcheck')}
            className={`px-3 py-1.5 rounded-lg transition-colors ${
              section === 'spellcheck'
                ? 'bg-[#00F5D4]/20 text-[#00F5D4]'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Wörtertest
          </button>
        </div>
      </div>

      {section === 'spellcheck' ? (
        <SpellcheckLabView />
      ) : (
        <div className="bg-[#0B1022] border border-slate-800 rounded-2xl p-6 flex flex-col gap-4 text-sm text-slate-300">
          <div>
            <h2 className="font-bold text-slate-100">1. Gleiche Frage, reihum</h2>
            <p className="text-xs text-slate-400 mt-1">
              Alle spielen auf derselben Frage abwechselnd weiter. Solange du rechtzeitig ein gültiges Wort absendest, geht der Zug direkt weiter.
            </p>
          </div>
          <div>
            <h2 className="font-bold text-slate-100">2. Letzte Chance (Nachziehen)</h2>
            <p className="text-xs text-slate-400 mt-1">
              Schafft es ein Spieler nicht rechtzeitig, verliert er 1 Leben. Danach müssen alle anderen noch ein Wort zu dieser Frage nachlegen – wer es nicht schafft, verliert ebenfalls 1 Leben. Erst danach kommt eine neue Frage.
            </p>
          </div>
          <div>
            <h2 className="font-bold text-slate-100">3. Schlaue Rechtschreibhilfe</h2>
            <p className="text-xs text-slate-400 mt-1">
              Offensichtliche Tippfehler (z. B. Groß-/Kleinschreibung, ss/ß oder ein verwechselter Buchstabe) werden automatisch korrigiert. Fantasiewörter bleiben gesperrt.
            </p>
          </div>
          <div>
            <h2 className="font-bold text-slate-100">4. Teamrunde (ab 3 Spielern)</h2>
            <p className="text-xs text-slate-400 mt-1">
              Team Cyan und Team Koralle teilen sich jeweils ihre Leben und ihre Tiefe. Alle im aktiven Team dürfen gleichzeitig antworten – der erste gültige Treffer gibt an das andere Team weiter. Jedes Team hat einmal pro Partie eine 30-Sekunden-Auszeit zum kurzen Absprechen.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

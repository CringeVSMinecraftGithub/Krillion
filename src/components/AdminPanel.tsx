import React, { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  Eraser,
  ImageOff,
  Loader2,
  Plus,
  RefreshCw,
  Shield,
  ShieldOff,
  Sparkles,
  Ticket,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type { AdminOverviewPayload } from '../shared/types.ts';
import { apiUrl } from '../utils/api.ts';
import { PlayerAvatar } from './PlayerAvatar.tsx';

type AdminSection = 'accounts' | 'records' | 'blocked';

interface AdminPanelProps {
  currentUserId: string;
  onNotify: (message: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({ currentUserId, onNotify }) => {
  const [section, setSection] = useState<AdminSection>('accounts');
  const [overview, setOverview] = useState<AdminOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [newBlockedWord, setNewBlockedWord] = useState('');
  const [accountFilter, setAccountFilter] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(apiUrl('/api/admin'), {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok || !json?.ok || !json?.overview) {
        setError(json?.error || 'Admin-Daten konnten nicht geladen werden.');
        return;
      }
      setOverview(json.overview as AdminOverviewPayload);
    } catch {
      setError('Verbindung zum Server fehlgeschlagen.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const runAction = async (
    key: string,
    payload: Record<string, unknown>,
    successMessage: string
  ) => {
    setBusyKey(key);
    try {
      const res = await fetch(apiUrl('/api/admin'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json?.ok || !json?.overview) {
        onNotify(json?.error || 'Aktion fehlgeschlagen.', 'error');
        return false;
      }
      setOverview(json.overview as AdminOverviewPayload);
      setConfirmKey(null);
      onNotify(successMessage, 'success');
      return true;
    } catch {
      onNotify('Verbindung zum Server fehlgeschlagen.', 'error');
      return false;
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddBlocked = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newBlockedWord.trim();
    if (clean.length < 2) return;
    const ok = await runAction(
      'add_blocked',
      { action: 'add_blocked_word', word: clean },
      `„${clean}“ zur Sperrliste hinzugefügt.`
    );
    if (ok) setNewBlockedWord('');
  };

  if (loading && !overview) {
    return (
      <div className="rounded-2xl bg-[#0B1022]/90 border border-slate-800 p-10 flex items-center justify-center gap-2 text-sm text-slate-400">
        <Loader2 className="w-4 h-4 animate-spin text-[#00F5D4]" />
        <span>Admin-Bereich wird geladen…</span>
      </div>
    );
  }

  if (error || !overview) {
    return (
      <div className="rounded-2xl bg-[#0B1022]/90 border border-rose-500/35 p-8 text-center flex flex-col items-center gap-3">
        <p className="text-sm text-rose-300">{error || 'Zugriff verweigert.'}</p>
        <button
          type="button"
          onClick={() => void loadOverview()}
          className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-100 cursor-pointer"
        >
          Erneut laden
        </button>
      </div>
    );
  }

  const filterLower = accountFilter.trim().toLowerCase();
  const filteredAccounts = filterLower
    ? overview.accounts.filter(
        (a) =>
          a.username.toLowerCase().includes(filterLower) ||
          a.displayName.toLowerCase().includes(filterLower)
      )
    : overview.accounts;

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-2xl bg-[#0B1022]/90 border border-amber-400/30 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-[#070B18] border border-slate-800 p-1 gap-1">
          {(
            [
              { id: 'accounts', label: `Konten (${overview.accounts.length})`, icon: Users },
              { id: 'records', label: `Rekorde (${overview.leaderboard.length})`, icon: Trophy },
              { id: 'blocked', label: `Sperrliste (${overview.blockedWords.length})`, icon: Ban },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setSection(tab.id);
                  setConfirmKey(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-400 text-[#050814]'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => void loadOverview()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Aktualisieren</span>
        </button>
      </div>

      {/* ACCOUNTS SECTION */}
      {section === 'accounts' && (
        <div className="rounded-2xl bg-[#0B1022]/90 border border-slate-800/90 p-4 flex flex-col gap-3">
          <input
            type="text"
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            placeholder="Konten filtern (Name oder @Benutzername)…"
            className="h-10 rounded-xl bg-[#070B18] border border-slate-700/90 focus:border-amber-400 px-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          <div className="flex flex-col gap-2">
            {filteredAccounts.map((acc) => {
              const protectedAcc = acc.isPrimaryAdmin || acc.id === currentUserId;
              const delKey = `del_acc:${acc.id}`;
              return (
                <div
                  key={acc.id}
                  className={`rounded-xl bg-[#070B18] border p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                    acc.banned ? 'border-rose-500/45' : 'border-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <PlayerAvatar
                      name={acc.displayName}
                      color={acc.color}
                      avatar={acc.avatar}
                      customAvatarUrl={acc.customAvatarUrl}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-slate-100 truncate">
                          {acc.displayName}
                        </span>
                        <span className="text-xs text-slate-400">@{acc.username}</span>
                        {acc.isPrimaryAdmin ? (
                          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                            · Haupt-Admin
                          </span>
                        ) : acc.isAdmin ? (
                          <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                            · Admin
                          </span>
                        ) : null}
                        {acc.banned && (
                          <span className="text-[10px] font-bold uppercase tracking-wider text-rose-400">
                            · Gesperrt
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-mono tabular-nums text-slate-400 mt-0.5">
                        Lv. {acc.level} ({acc.xp} XP) · {acc.gamesPlayed} Spiele ({acc.gamesWon} Siege) ·{' '}
                        {acc.unscratchedTickets} Lose
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() =>
                        void runAction(
                          `t:${acc.id}`,
                          { action: 'grant_rewards', targetUserId: acc.id, tickets: 1, xp: 0 },
                          `+1 Rubbellos an ${acc.displayName} vergeben.`
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-amber-200 cursor-pointer"
                    >
                      <Ticket className="w-3 h-3" />
                      +1 Los
                    </button>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() =>
                        void runAction(
                          `x:${acc.id}`,
                          { action: 'grant_rewards', targetUserId: acc.id, tickets: 0, xp: 200 },
                          `+200 XP an ${acc.displayName} vergeben.`
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-cyan-200 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      +200 XP
                    </button>
                    {acc.hasCustomAvatar && (
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() =>
                          void runAction(
                            `av:${acc.id}`,
                            { action: 'remove_avatar', targetUserId: acc.id },
                            `Profilbild von ${acc.displayName} entfernt.`
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 cursor-pointer"
                      >
                        <ImageOff className="w-3 h-3" />
                        Foto weg
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={protectedAcc || busyKey !== null}
                      onClick={() =>
                        void runAction(
                          `adm:${acc.id}`,
                          { action: 'set_admin', targetUserId: acc.id, isAdmin: !acc.isAdmin },
                          acc.isAdmin
                            ? `Admin-Rechte von ${acc.displayName} entfernt.`
                            : `${acc.displayName} ist jetzt Admin.`
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] font-semibold text-slate-200 cursor-pointer"
                    >
                      {acc.isAdmin ? <ShieldOff className="w-3 h-3" /> : <Shield className="w-3 h-3" />}
                      {acc.isAdmin ? 'Entziehen' : 'Admin'}
                    </button>
                    <button
                      type="button"
                      disabled={protectedAcc || busyKey !== null}
                      onClick={() =>
                        void runAction(
                          `ban:${acc.id}`,
                          { action: 'set_banned', targetUserId: acc.id, banned: !acc.banned },
                          acc.banned
                            ? `${acc.displayName} entsperrt.`
                            : `${acc.displayName} gesperrt.`
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-950/60 border border-rose-500/40 hover:bg-rose-900/60 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] font-semibold text-rose-200 cursor-pointer"
                    >
                      <Ban className="w-3 h-3" />
                      {acc.banned ? 'Entsperren' : 'Sperren'}
                    </button>
                    {confirmKey === delKey ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() =>
                            void runAction(
                              delKey,
                              { action: 'delete_account', targetUserId: acc.id },
                              `Konto ${acc.displayName} gelöscht.`
                            )
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Wirklich löschen
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmKey(null)}
                          className="p-1.5 rounded-lg bg-slate-800 text-slate-300 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={protectedAcc || busyKey !== null}
                        title="Konto löschen"
                        onClick={() => setConfirmKey(delKey)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-900/70 disabled:opacity-40 disabled:cursor-not-allowed text-slate-300 hover:text-rose-200 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {filteredAccounts.length === 0 && (
              <p className="text-xs text-slate-400 text-center py-4">Keine Konten gefunden.</p>
            )}
          </div>
        </div>
      )}

      {/* RECORDS SECTION */}
      {section === 'records' && (
        <div className="flex flex-col gap-4">
          <div className="rounded-2xl bg-[#0B1022]/90 border border-slate-800/90 p-4 flex flex-col gap-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Bestenliste & Rekordwörter ({overview.leaderboard.length})
            </h3>
            <div className="flex flex-col gap-2">
              {overview.leaderboard.map((row) => {
                const delKey = `del_lb:${row.playerKey}`;
                return (
                  <div
                    key={row.playerKey}
                    className="rounded-xl bg-[#070B18] border border-slate-800 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-100 truncate">
                        {row.playerName}{' '}
                        <span className="text-xs font-mono text-slate-400">
                          · {row.totalScore.toLocaleString('de-DE')} Pkt. · {row.gamesWon}S/{row.gamesPlayed}
                        </span>
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Bestes Wort:{' '}
                        {row.bestSingleWord ? (
                          <span className="text-amber-300 font-semibold">
                            „{row.bestSingleWord}“ ({row.bestSingleWordPoints} Pkt.)
                          </span>
                        ) : (
                          <span className="text-slate-500">keines</span>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {row.bestSingleWord && (
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() =>
                            void runAction(
                              `clr:${row.playerKey}`,
                              { action: 'clear_record_word', playerKey: row.playerKey },
                              `Rekordwort von ${row.playerName} gelöscht.`
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-400/40 hover:bg-amber-500/25 text-amber-200 text-[11px] font-bold cursor-pointer"
                        >
                          <Eraser className="w-3 h-3" />
                          Wort löschen
                        </button>
                      )}
                      {confirmKey === delKey ? (
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() =>
                            void runAction(
                              delKey,
                              { action: 'delete_leaderboard_entry', playerKey: row.playerKey },
                              `Eintrag ${row.playerName} entfernt.`
                            )
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Eintrag löschen
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmKey(delKey)}
                          title="Gesamten Eintrag löschen"
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-900/70 text-slate-300 hover:text-rose-200 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              {overview.leaderboard.length === 0 && (
                <p className="text-xs text-slate-400 text-center py-4">Keine Rekorde vorhanden.</p>
              )}
            </div>
          </div>

          <div className="rounded-2xl bg-[#0B1022]/90 border border-slate-800/90 p-4 flex flex-col gap-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Letzte Partien ({overview.recentMatches.length})
            </h3>
            <div className="flex flex-col gap-2">
              {overview.recentMatches.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl bg-[#070B18] border border-slate-800 px-3.5 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="text-slate-200 truncate">
                    <span className="font-mono text-[#00F5D4]">{m.roomCode}</span> · Sieger:{' '}
                    <strong>{m.winnerName}</strong> ({m.winnerDepth.toLocaleString('de-DE')} m ·{' '}
                    {m.playerCount} Spieler)
                  </span>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() =>
                      void runAction(
                        `dm:${m.id}`,
                        { action: 'delete_match_record', id: m.id },
                        `Partie ${m.roomCode} entfernt.`
                      )
                    }
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-900/70 text-slate-400 hover:text-rose-200 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {overview.recentMatches.length === 0 && (
                <p className="text-xs text-slate-400 text-center py-3">Keine Partien gespeichert.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* BLOCKED WORDS SECTION */}
      {section === 'blocked' && (
        <div className="rounded-2xl bg-[#0B1022]/90 border border-slate-800/90 p-4 flex flex-col gap-4">
          <form onSubmit={handleAddBlocked} className="flex gap-2">
            <input
              type="text"
              value={newBlockedWord}
              onChange={(e) => setNewBlockedWord(e.target.value)}
              placeholder="Troll- oder unerwünschtes Wort dauerhaft sperren…"
              maxLength={48}
              className="flex-1 h-10 rounded-xl bg-[#070B18] border border-slate-700/90 focus:border-rose-400 px-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busyKey !== null || newBlockedWord.trim().length < 2}
              className="inline-flex items-center gap-1.5 px-4 h-10 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Sperren
            </button>
          </form>

          {overview.blockedWords.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-4">
              Noch keine eigenen Wörter gesperrt.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {overview.blockedWords.map((entry) => (
                <div
                  key={entry.key}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#070B18] border border-rose-500/35 text-xs text-rose-100"
                >
                  <span className="font-semibold">{entry.word}</span>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    aria-label={`${entry.word} von Sperrliste entfernen`}
                    onClick={() =>
                      void runAction(
                        `rmb:${entry.key}`,
                        { action: 'remove_blocked_word', key: entry.key },
                        `„${entry.word}“ wieder freigegeben.`
                      )
                    }
                    className="text-rose-300 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import {
  Check,
  Loader2,
  LogIn,
  Mail,
  Search,
  Swords,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { ActionResult } from '../hooks/useAuthAndSocial.ts';
import { BANNER_STYLES, TITLE_LABELS } from '../shared/progression.ts';
import type {
  AccountPublic,
  FriendSummary,
  SocialSnapshot,
  UserMiniProfile,
} from '../shared/types.ts';
import { PlayerAvatar } from './PlayerAvatar.tsx';

interface FriendsViewProps {
  account: AccountPublic | null;
  social: SocialSnapshot;
  onGoToProfile: () => void;
  onSearchUsers: (query: string) => Promise<ActionResult<UserMiniProfile[]>>;
  onSendFriendRequest: (target: {
    targetUserId?: string;
    username?: string;
  }) => Promise<ActionResult<SocialSnapshot>>;
  onRespondFriendRequest: (
    requestId: string,
    accept: boolean
  ) => Promise<ActionResult<SocialSnapshot>>;
  onCancelFriendRequest: (requestId: string) => Promise<ActionResult<SocialSnapshot>>;
  onRemoveFriend: (friendId: string) => Promise<ActionResult<SocialSnapshot>>;
  onChallengeFriend: (friend: FriendSummary) => void;
  onInviteFriendToRoom: (friendId: string) => Promise<void>;
  onRespondInvite: (inviteId: string, accept: boolean) => Promise<void>;
  onNotify: (message: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const FriendsView: React.FC<FriendsViewProps> = ({
  account,
  social,
  onGoToProfile,
  onSearchUsers,
  onSendFriendRequest,
  onRespondFriendRequest,
  onCancelFriendRequest,
  onRemoveFriend,
  onChallengeFriend,
  onInviteFriendToRoom: _onInviteFriendToRoom,
  onRespondInvite,
  onNotify,
}) => {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<UserMiniProfile[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  useEffect(() => {
    if (!account) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setHasSearched(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      const res = await onSearchUsers(trimmed);
      if (cancelled) return;
      setSearching(false);
      setHasSearched(true);
      if (res.ok && Array.isArray(res.data)) {
        setResults(res.data);
      } else {
        setResults([]);
      }
    }, 260);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [account, onSearchUsers, query]);

  if (!account) {
    return (
      <div className="max-w-xl mx-auto w-full rounded-3xl bg-[#0B1022]/92 border border-slate-800/90 p-8 text-center flex flex-col items-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-[#00F5D4]/12 border border-[#00F5D4]/35 flex items-center justify-center text-[#00F5D4]">
          <Users className="w-7 h-7" />
        </div>
        <div>
          <h1 className="font-display text-2xl font-extrabold text-slate-50">Freunde & Duelle</h1>
          <p className="text-sm text-slate-400 mt-1.5 max-w-md">
            Melde dich an oder erstelle ein Konto, um Freunde hinzuzufügen, 1v1-Duelle zu starten
            und eure gemeinsame Bilanz zu speichern.
          </p>
        </div>
        <button
          type="button"
          onClick={onGoToProfile}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#00F5D4] hover:bg-[#22ffe0] text-[#050814] font-display font-extrabold text-sm transition-colors cursor-pointer"
        >
          <LogIn className="w-4 h-4" />
          <span>Zum Profil & Anmelden</span>
        </button>
      </div>
    );
  }

  const friendIds = new Set(social.friends.map((f) => f.id));
  const outgoingToIds = new Set(social.outgoingRequests.map((r) => r.to.id));
  const incomingFromIds = new Set(social.incomingRequests.map((r) => r.from.id));

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      onNotify('Bitte gib mindestens 2 Zeichen ein.', 'info');
      return;
    }
    setSearching(true);
    const res = await onSearchUsers(trimmed);
    setSearching(false);
    setHasSearched(true);
    if (res.ok && Array.isArray(res.data)) {
      setResults(res.data);
    } else {
      onNotify(res.error || 'Suche fehlgeschlagen.', 'error');
    }
  };

  const handleSendRequest = async (user: UserMiniProfile) => {
    setBusyId(`req:${user.id}`);
    const res = await onSendFriendRequest({ targetUserId: user.id });
    setBusyId(null);
    if (res.ok) {
      onNotify(`Freundschaftsanfrage an ${user.displayName} gesendet.`, 'success');
    } else {
      onNotify(res.error || 'Anfrage fehlgeschlagen.', 'error');
    }
  };

  const handleRespondRequest = async (requestId: string, accept: boolean, name: string) => {
    setBusyId(`resp:${requestId}`);
    const res = await onRespondFriendRequest(requestId, accept);
    setBusyId(null);
    if (res.ok) {
      onNotify(
        accept ? `${name} ist jetzt in deiner Freundesliste!` : `Anfrage von ${name} abgelehnt.`,
        accept ? 'success' : 'info'
      );
    } else {
      onNotify(res.error || 'Aktion fehlgeschlagen.', 'error');
    }
  };

  const handleCancelRequest = async (requestId: string) => {
    setBusyId(`cancel:${requestId}`);
    const res = await onCancelFriendRequest(requestId);
    setBusyId(null);
    if (res.ok) {
      onNotify('Anfrage zurückgezogen.', 'info');
    } else {
      onNotify(res.error || 'Konnte Anfrage nicht abbrechen.', 'error');
    }
  };

  const handleRemoveFriend = async (friend: FriendSummary) => {
    setBusyId(`rm:${friend.id}`);
    const res = await onRemoveFriend(friend.id);
    setBusyId(null);
    setConfirmRemoveId(null);
    if (res.ok) {
      onNotify(`${friend.displayName} wurde entfernt.`, 'info');
    } else {
      onNotify(res.error || 'Entfernen fehlgeschlagen.', 'error');
    }
  };

  return (
    <div className="max-w-4xl mx-auto w-full flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-50">
            Freunde & Duelle
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Fordere Freunde direkt zum 1v1 heraus oder lade sie in deiner Lobby über „Freunde
            einladen“ dazu.
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums text-slate-400">
          {social.friends.length} {social.friends.length === 1 ? 'Freund' : 'Freunde'}
        </span>
      </div>

      {/* Incoming Room / 1v1 Invites */}
      {social.incomingInvites.length > 0 && (
        <section className="rounded-2xl bg-[#0B1426] border border-[#00F5D4]/40 p-4 flex flex-col gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#00F5D4]">
            <Mail className="w-4 h-4" />
            <span>Offene Spieleinladungen ({social.incomingInvites.length})</span>
          </div>
          <div className="flex flex-col gap-2">
            {social.incomingInvites.map((inv) => (
              <div
                key={inv.id}
                className="rounded-xl bg-[#070B18] border border-slate-800 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <PlayerAvatar
                    name={inv.from.displayName}
                    color={inv.from.color}
                    avatar={inv.from.avatar}
                    customAvatarUrl={inv.from.customAvatarUrl}
                    avatarAnimation={inv.from.avatarAnimation}
                    avatarFrame={inv.from.avatarFrame}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-100 truncate">
                      {inv.from.displayName}
                    </p>
                    <p className="text-xs text-slate-400">
                      {inv.kind === 'duel_1v1' ? '1v1-Herausforderung' : 'Lobby-Einladung'} · Raum{' '}
                      <span className="font-mono font-bold text-[#00F5D4]">{inv.roomCode}</span>
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void onRespondInvite(inv.id, true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#00F5D4] hover:bg-[#22ffe0] text-[#050814] text-xs font-extrabold transition-colors cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Beitreten</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onRespondInvite(inv.id, false)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Ablehnen</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Search & Add Friends */}
      <section className="rounded-2xl bg-[#0B1022]/90 border border-slate-800/90 p-4 sm:p-5 flex flex-col gap-3.5">
        <form onSubmit={handleSearchSubmit} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Spieler nach Benutzername oder Anzeigename suchen…"
              maxLength={32}
              className="w-full h-11 rounded-xl bg-[#070B18] border border-slate-700/90 focus:border-[#00F5D4] pl-10 pr-4 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="px-4 h-11 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs sm:text-sm font-bold text-slate-100 transition-colors cursor-pointer"
          >
            {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Suchen'}
          </button>
        </form>

        {hasSearched && (
          <div className="flex flex-col gap-2">
            {results.length === 0 ? (
              <p className="text-xs text-slate-400 px-1">
                Keine passenden Profile für „{query.trim()}“ gefunden.
              </p>
            ) : (
              results.map((user) => {
                const isFriend = friendIds.has(user.id);
                const isOutgoing = outgoingToIds.has(user.id);
                const isIncoming = incomingFromIds.has(user.id);
                const incomingReq = isIncoming
                  ? social.incomingRequests.find((r) => r.from.id === user.id)
                  : undefined;
                return (
                  <div
                    key={user.id}
                    className="rounded-xl bg-[#070B18] border border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <PlayerAvatar
                        name={user.displayName}
                        color={user.color}
                        avatar={user.avatar}
                        customAvatarUrl={user.customAvatarUrl}
                        equippedPet={user.equippedPet}
                        avatarAnimation={user.avatarAnimation}
                        avatarFrame={user.avatarFrame}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-100 truncate">
                          {user.displayName}
                        </p>
                        <p className="text-xs text-slate-400 truncate">
                          @{user.username}
                          {user.equippedTitle && TITLE_LABELS[user.equippedTitle]
                            ? ` · ${TITLE_LABELS[user.equippedTitle]}`
                            : ''}
                          {typeof user.level === 'number' ? ` · Lv. ${user.level}` : ''}
                        </p>
                      </div>
                    </div>
                    {isFriend ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300">
                        <UserCheck className="w-3.5 h-3.5" />
                        Befreundet
                      </span>
                    ) : isOutgoing ? (
                      <span className="text-xs text-slate-400">Angefragt</span>
                    ) : incomingReq ? (
                      <button
                        type="button"
                        disabled={busyId === `resp:${incomingReq.id}`}
                        onClick={() =>
                          void handleRespondRequest(incomingReq.id, true, user.displayName)
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#00F5D4] text-[#050814] text-xs font-extrabold cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Annehmen
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === `req:${user.id}`}
                        onClick={() => void handleSendRequest(user)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#00F5D4]/15 border border-[#00F5D4]/45 hover:bg-[#00F5D4]/25 text-[#00F5D4] text-xs font-bold transition-colors cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        Hinzufügen
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </section>

      {/* Incoming Friend Requests */}
      {social.incomingRequests.length > 0 && (
        <section className="rounded-2xl bg-[#0B1022]/90 border border-slate-800/90 p-4 sm:p-5 flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-amber-300">
            Eingehende Anfragen ({social.incomingRequests.length})
          </h2>
          <div className="flex flex-col gap-2">
            {social.incomingRequests.map((req) => (
              <div
                key={req.id}
                className="rounded-xl bg-[#070B18] border border-slate-800 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <PlayerAvatar
                    name={req.from.displayName}
                    color={req.from.color}
                    avatar={req.from.avatar}
                    customAvatarUrl={req.from.customAvatarUrl}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-100 truncate">
                      {req.from.displayName}
                    </p>
                    <p className="text-xs text-slate-400">@{req.from.username}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === `resp:${req.id}`}
                    onClick={() => void handleRespondRequest(req.id, true, req.from.displayName)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/50 hover:bg-emerald-500/30 text-emerald-200 text-xs font-bold cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Annehmen
                  </button>
                  <button
                    type="button"
                    disabled={busyId === `resp:${req.id}`}
                    onClick={() => void handleRespondRequest(req.id, false, req.from.displayName)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    Ablehnen
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Friends List */}
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-slate-300">
          Deine Freundesliste
        </h2>
        {social.friends.length === 0 ? (
          <div className="rounded-2xl bg-[#0B1022]/80 border border-slate-800/80 p-8 text-center text-sm text-slate-400">
            Noch keine Freunde hinzugefügt. Nutze die Suche oben, um andere Profile zu finden.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {social.friends.map((friend) => {
              const hasMatches = friend.h2h.matches > 0;
              const confirming = confirmRemoveId === friend.id;
              const banner = friend.equippedBanner ? BANNER_STYLES[friend.equippedBanner] : undefined;
              const titleLabel = friend.equippedTitle ? TITLE_LABELS[friend.equippedTitle] : undefined;
              return (
                <div
                  key={friend.id}
                  style={banner ? { backgroundImage: banner.gradient } : undefined}
                  className="rounded-2xl bg-[#0B1022]/90 border border-slate-800/90 p-4 flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <PlayerAvatar
                        name={friend.displayName}
                        color={friend.color}
                        avatar={friend.avatar}
                        customAvatarUrl={friend.customAvatarUrl}
                        equippedPet={friend.equippedPet}
                        avatarAnimation={friend.avatarAnimation}
                        avatarFrame={friend.avatarFrame}
                        showPet
                        size="md"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-slate-100 truncate">
                          {friend.displayName}
                        </p>
                        {titleLabel && (
                          <p className="text-[11px] font-medium text-[#00F5D4]/85 truncate">
                            {titleLabel}
                          </p>
                        )}
                        <p className="text-xs text-slate-400 truncate">
                          @{friend.username}
                          {typeof friend.level === 'number' ? ` · Lv. ${friend.level}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-[11px] text-slate-500 block">
                        Bilanz
                      </span>
                      {hasMatches ? (
                        <span className="font-mono text-sm font-extrabold tabular-nums">
                          <span className="text-emerald-300">{friend.h2h.wins}S</span>
                          <span className="text-slate-600 mx-1">–</span>
                          <span className="text-rose-300">{friend.h2h.losses}N</span>
                        </span>
                      ) : (
                        <span className="text-xs text-slate-500">0–0</span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                    <button
                      type="button"
                      onClick={() => onChallengeFriend(friend)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl bg-[#00F5D4]/14 border border-[#00F5D4]/45 hover:bg-[#00F5D4]/24 text-[#00F5D4] text-xs font-extrabold transition-colors cursor-pointer"
                    >
                      <Swords className="w-3.5 h-3.5" />
                      <span>1v1-Duell starten</span>
                    </button>

                    {confirming ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busyId === `rm:${friend.id}`}
                          onClick={() => void handleRemoveFriend(friend)}
                          className="h-9 px-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                        >
                          Ja, weg
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveId(null)}
                          className="h-9 px-2 rounded-xl bg-slate-800 text-slate-300 text-xs cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        title="Freund entfernen"
                        aria-label={`${friend.displayName} entfernen`}
                        onClick={() => setConfirmRemoveId(friend.id)}
                        className="h-9 w-9 rounded-xl bg-[#070B18] border border-slate-800 hover:border-rose-500/50 text-slate-400 hover:text-rose-300 flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Outgoing Requests */}
      {social.outgoingRequests.length > 0 && (
        <section className="rounded-2xl bg-[#0B1022]/80 border border-slate-800/80 p-4 flex flex-col gap-2.5">
          <h2 className="text-sm font-semibold text-slate-300">
            Gesendete Anfragen ({social.outgoingRequests.length})
          </h2>
          {social.outgoingRequests.map((req) => (
            <div
              key={req.id}
              className="rounded-xl bg-[#070B18] border border-slate-800 px-3.5 py-2 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <PlayerAvatar
                  name={req.to.displayName}
                  color={req.to.color}
                  avatar={req.to.avatar}
                  customAvatarUrl={req.to.customAvatarUrl}
                  size="xs"
                />
                <span className="text-xs font-semibold text-slate-200 truncate">
                  {req.to.displayName} <span className="text-slate-500">@{req.to.username}</span>
                </span>
              </div>
              <button
                type="button"
                disabled={busyId === `cancel:${req.id}`}
                onClick={() => void handleCancelRequest(req.id)}
                className="text-xs text-slate-400 hover:text-rose-300 transition-colors cursor-pointer"
              >
                Zurückziehen
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
};

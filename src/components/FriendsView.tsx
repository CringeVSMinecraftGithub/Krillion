import React, { useEffect, useState } from 'react';
import {
  Check,
  Loader2,
  Mail,
  Search,
  Send,
  Swords,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { ActionResult, UserSearchMatch } from '../hooks/useAuthAndSocial.ts';
import type { AccountPublic, FriendSummary, SocialSnapshot } from '../shared/types.ts';
import { PlayerAvatar } from './PlayerAvatar.tsx';

interface FriendsViewProps {
  account: AccountPublic | null;
  social: SocialSnapshot | null;
  activeRoomCode?: string | null;
  onGoToProfile: () => void;
  onSearchUsers: (query: string) => Promise<UserSearchMatch[]>;
  onSendFriendRequest: (target: string) => Promise<ActionResult>;
  onRespondFriendRequest: (fromUserId: string, accept: boolean) => Promise<ActionResult>;
  onCancelFriendRequest: (toUserId: string) => Promise<ActionResult>;
  onRemoveFriend: (friendId: string) => Promise<ActionResult>;
  onChallengeFriend: (friend: FriendSummary) => void;
  onInviteFriendToRoom: (friendId: string) => Promise<void>;
  onRespondInvite: (inviteId: string, accept: boolean) => Promise<void>;
  onNotify: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const FriendsView: React.FC<FriendsViewProps> = ({
  account,
  social,
  activeRoomCode,
  onGoToProfile,
  onSearchUsers,
  onSendFriendRequest,
  onRespondFriendRequest,
  onCancelFriendRequest,
  onRemoveFriend,
  onChallengeFriend,
  onInviteFriendToRoom,
  onRespondInvite,
  onNotify,
}) => {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<UserSearchMatch[]>([]);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  useEffect(() => {
    const clean = query.trim();
    if (!account || clean.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      const matches = await onSearchUsers(clean);
      if (!cancelled) {
        setResults(matches);
        setSearching(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [account, onSearchUsers, query]);

  if (!account) {
    return (
      <div className="max-w-lg mx-auto w-full bg-[#0B1022] border border-slate-800 rounded-2xl p-8 flex flex-col items-center text-center gap-4 my-6">
        <Users className="w-8 h-8 text-[#00F5D4]" />
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-extrabold text-slate-50">Freunde & 1v1-Duelle</h1>
          <p className="text-sm text-slate-400">
            Melde dich an, um andere Spieler hinzuzufügen, sie zu 1v1-Partien herauszufordern und
            eure direkte Bilanz zu verfolgen.
          </p>
        </div>
        <button
          type="button"
          onClick={onGoToProfile}
          className="px-5 py-2.5 rounded-xl bg-[#00F5D4] hover:bg-cyan-300 text-slate-950 font-extrabold text-xs transition-colors"
        >
          Anmelden / Registrieren
        </button>
      </div>
    );
  }

  const friends = social?.friends ?? [];
  const incomingRequests = social?.incomingRequests ?? [];
  const outgoingRequests = social?.outgoingRequests ?? [];
  const incomingInvites = social?.incomingInvites ?? [];

  const handleSendRequest = async (target: string, userId?: string) => {
    const key = `req:${userId || target}`;
    setBusyKey(key);
    const res = await onSendFriendRequest(target);
    setBusyKey(null);
    if (res.ok) {
      onNotify('Freundschaftsanfrage gesendet.', 'success');
      if (query.trim().length >= 2) {
        const refreshed = await onSearchUsers(query.trim());
        setResults(refreshed);
      }
    } else {
      onNotify(res.error || 'Anfrage fehlgeschlagen.', 'error');
    }
  };

  const handleRespondRequest = async (fromUserId: string, accept: boolean) => {
    setBusyKey(`resp:${fromUserId}`);
    const res = await onRespondFriendRequest(fromUserId, accept);
    setBusyKey(null);
    if (res.ok) {
      onNotify(accept ? 'Freundschaft angenommen!' : 'Anfrage abgelehnt.', accept ? 'success' : 'info');
      if (query.trim().length >= 2) {
        const refreshed = await onSearchUsers(query.trim());
        setResults(refreshed);
      }
    } else {
      onNotify(res.error || 'Aktion fehlgeschlagen.', 'error');
    }
  };

  const handleCancelRequest = async (toUserId: string) => {
    setBusyKey(`cancel:${toUserId}`);
    const res = await onCancelFriendRequest(toUserId);
    setBusyKey(null);
    if (res.ok) {
      onNotify('Anfrage zurückgezogen.', 'info');
      if (query.trim().length >= 2) {
        const refreshed = await onSearchUsers(query.trim());
        setResults(refreshed);
      }
    } else {
      onNotify(res.error || 'Aktion fehlgeschlagen.', 'error');
    }
  };

  const handleRemove = async (friend: FriendSummary) => {
    setBusyKey(`rem:${friend.id}`);
    const res = await onRemoveFriend(friend.id);
    setBusyKey(null);
    if (res.ok) {
      onNotify(`${friend.displayName} entfernt.`, 'info');
      if (query.trim().length >= 2) {
        const refreshed = await onSearchUsers(query.trim());
        setResults(refreshed);
      }
    } else {
      onNotify(res.error || 'Entfernen fehlgeschlagen.', 'error');
    }
  };

  return (
    <div className="max-w-4xl mx-auto w-full flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-50">Freunde</h1>
          <p className="text-sm text-slate-400">
            Finde Spieler, lade sie ein oder starte ein direktes 1v1-Duell.
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums text-slate-400">
          {friends.length} {friends.length === 1 ? 'Freund' : 'Freunde'}
        </span>
      </div>

      {/* User Search */}
      <section className="bg-[#0B1022] border border-slate-800 rounded-2xl p-5 flex flex-col gap-3.5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Benutzername suchen (mind. 2 Zeichen)..."
            className="w-full rounded-xl bg-[#070B18] border border-slate-700 pl-10 pr-10 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#00F5D4]"
          />
          {searching && (
            <Loader2 className="w-4 h-4 text-[#00F5D4] animate-spin absolute right-3.5 top-1/2 -translate-y-1/2" />
          )}
        </div>

        {query.trim().length >= 2 && !searching && results.length === 0 && (
          <p className="text-xs text-slate-500">Kein Spieler mit „{query.trim()}“ gefunden.</p>
        )}

        {results.length > 0 && (
          <div className="divide-y divide-slate-800/70">
            {results.map((u) => (
              <div key={u.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <PlayerAvatar
                    name={u.displayName}
                    color={u.color}
                    avatar={u.avatar}
                    customAvatarUrl={u.customAvatarUrl}
                    equippedPet={u.equippedPet}
                    avatarAnimation={u.avatarAnimation}
                    avatarFrame={u.avatarFrame}
                    showPet
                    size="md"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-sm font-bold text-slate-100 truncate">{u.displayName}</span>
                      {typeof u.level === 'number' && (
                        <span className="text-[11px] font-mono tabular-nums font-semibold text-slate-400 shrink-0">
                          Lv. {u.level}
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-mono text-slate-400 truncate">@{u.username}</div>
                  </div>
                </div>

                {u.relation === 'friend' ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#00F5D4] shrink-0">
                    <UserCheck className="w-3.5 h-3.5" />
                    Befreundet
                  </span>
                ) : u.relation === 'outgoing' ? (
                  <span className="text-xs font-semibold text-slate-400 shrink-0">Angefragt</span>
                ) : u.relation === 'incoming' ? (
                  <button
                    type="button"
                    disabled={busyKey === `resp:${u.id}`}
                    onClick={() => void handleRespondRequest(u.id, true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#00F5D4] hover:bg-cyan-300 text-slate-950 text-xs font-extrabold shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Annehmen
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyKey === `req:${u.id}`}
                    onClick={() => void handleSendRequest(u.username, u.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold shrink-0"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-[#00F5D4]" />
                    Anfrage senden
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Incoming Room Invites */}
      {incomingInvites.length > 0 && (
        <section className="bg-[#0B1022] border border-[#00F5D4]/35 rounded-2xl p-5 flex flex-col gap-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[#00F5D4]">
            <Mail className="w-4 h-4" />
            <span>Einladungen ({incomingInvites.length})</span>
          </div>
          <div className="divide-y divide-slate-800/70">
            {incomingInvites.map((inv) => (
              <div key={inv.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <PlayerAvatar
                    name={inv.from.displayName}
                    color={inv.from.color}
                    avatar={inv.from.avatar}
                    customAvatarUrl={inv.from.customAvatarUrl}
                    avatarFrame={inv.from.avatarFrame}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-100 truncate">
                      {inv.from.displayName}{' '}
                      <span className="font-normal text-slate-400">
                        {inv.kind === 'duel_1v1' ? 'fordert dich zum 1v1 heraus' : 'lädt dich in eine Lobby ein'}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-[#00F5D4]">Raum {inv.roomCode}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void onRespondInvite(inv.id, true)}
                    className="px-3.5 py-1.5 rounded-xl bg-[#00F5D4] hover:bg-cyan-300 text-slate-950 font-extrabold text-xs"
                  >
                    Beitreten
                  </button>
                  <button
                    type="button"
                    onClick={() => void onRespondInvite(inv.id, false)}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs"
                  >
                    Ablehnen
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Pending Friend Requests */}
      {(incomingRequests.length > 0 || outgoingRequests.length > 0) && (
        <section className="bg-[#0B1022] border border-slate-800 rounded-2xl p-5 flex flex-col gap-4">
          {incomingRequests.length > 0 && (
            <div className="flex flex-col gap-2">
              <h2 className="text-sm font-bold text-slate-100">
                Eingehende Anfragen ({incomingRequests.length})
              </h2>
              <div className="divide-y divide-slate-800/70">
                {incomingRequests.map((req) => (
                  <div key={req.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <PlayerAvatar
                        name={req.from.displayName}
                        color={req.from.color}
                        avatar={req.from.avatar}
                        customAvatarUrl={req.from.customAvatarUrl}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <span className="text-sm font-semibold text-slate-100 truncate block">
                          {req.from.displayName}
                        </span>
                        <span className="text-xs font-mono text-slate-500">@{req.from.username}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyKey === `resp:${req.from.id}`}
                        onClick={() => void handleRespondRequest(req.from.id, true)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#00F5D4] hover:bg-cyan-300 text-slate-950 font-extrabold text-xs"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Annehmen
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === `resp:${req.from.id}`}
                        onClick={() => void handleRespondRequest(req.from.id, false)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs"
                      >
                        <X className="w-3.5 h-3.5" />
                        Ablehnen
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {outgoingRequests.length > 0 && (
            <div className="flex flex-col gap-2">
              <h2 className="text-sm font-bold text-slate-300">
                Gesendete Anfragen ({outgoingRequests.length})
              </h2>
              <div className="divide-y divide-slate-800/70">
                {outgoingRequests.map((req) => (
                  <div key={req.id} className="py-2 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PlayerAvatar
                        name={req.to.displayName}
                        color={req.to.color}
                        avatar={req.to.avatar}
                        customAvatarUrl={req.to.customAvatarUrl}
                        size="sm"
                      />
                      <span className="text-sm text-slate-200 truncate">{req.to.displayName}</span>
                      <span className="text-xs font-mono text-slate-500 truncate">
                        @{req.to.username}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={busyKey === `cancel:${req.to.id}`}
                      onClick={() => void handleCancelRequest(req.to.id)}
                      className="text-xs font-semibold text-slate-400 hover:text-[#FF2A85] shrink-0"
                    >
                      Abbrechen
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Friends List with H2H */}
      <section className="bg-[#0B1022] border border-slate-800 rounded-2xl p-5 flex flex-col gap-3">
        <h2 className="text-base font-bold text-slate-100">Deine Freundesliste</h2>
        {friends.length === 0 ? (
          <p className="text-sm text-slate-400 py-3">
            Noch keine Freunde gespeichert. Suche oben nach dem Benutzernamen deiner Mitspieler.
          </p>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {friends.map((friend) => (
              <div
                key={friend.id}
                className="py-3.5 flex flex-wrap items-center justify-between gap-3"
              >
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
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-sm font-bold text-slate-100 truncate">
                        {friend.displayName}
                      </span>
                      {typeof friend.level === 'number' && (
                        <span className="text-[11px] font-mono tabular-nums font-semibold text-slate-400 shrink-0">
                          Lv. {friend.level}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400 flex items-center gap-2 font-mono tabular-nums">
                      <span className="text-slate-500">@{friend.username}</span>
                      <span className="text-slate-700">·</span>
                      {friend.h2h.matches > 0 ? (
                        <span>
                          <span className="text-[#00F5D4] font-bold">{friend.h2h.wins}S</span>
                          {' · '}
                          <span className="text-[#FF2A85] font-bold">{friend.h2h.losses}N</span>
                        </span>
                      ) : (
                        <span className="font-sans text-slate-500">Noch kein Duell</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onChallengeFriend(friend)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FF2A85] hover:bg-pink-500 text-white font-extrabold text-xs transition-colors"
                  >
                    <Swords className="w-3.5 h-3.5" />
                    <span>1v1</span>
                  </button>

                  {activeRoomCode && (
                    <button
                      type="button"
                      onClick={() => void onInviteFriendToRoom(friend.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold text-xs transition-colors"
                    >
                      <Send className="w-3.5 h-3.5 text-[#00F5D4]" />
                      <span>Einladen</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={busyKey === `rem:${friend.id}`}
                    onClick={() => void handleRemove(friend)}
                    aria-label={`${friend.displayName} entfernen`}
                    className="p-2 rounded-xl text-slate-500 hover:text-[#FF2A85] hover:bg-slate-800/70 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

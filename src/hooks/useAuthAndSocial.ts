import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AccountPublic,
  AvatarAnimationId,
  AvatarFrameId,
  AvatarId,
  ChestOpenResult,
  ChestTierId,
  PetId,
  PlayerTitleId,
  ProfileBannerId,
  RewardDefinition,
  RoomInviteKind,
  ScratchTicket,
  ShellGameResult,
  SocialSnapshot,
  UserMiniProfile,
  WheelSpinResult,
} from '../shared/types.ts';
import { apiUrl } from '../utils/api.ts';

export interface ActionResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

export interface ProfileUpdatePatch {
  displayName?: string;
  color?: string;
  avatar?: AvatarId;
  useCustomAvatar?: boolean;
  equippedPet?: PetId | null;
  avatarAnimation?: AvatarAnimationId | null;
  avatarFrame?: AvatarFrameId | null;
  equippedTitle?: PlayerTitleId | null;
  equippedBanner?: ProfileBannerId | null;
  showLevelInGame?: boolean;
}

const EMPTY_SOCIAL: SocialSnapshot = {
  friends: [],
  incomingRequests: [],
  outgoingRequests: [],
  incomingInvites: [],
};

const MAX_AVATAR_BYTES = 240 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function estimateDataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  if (comma === -1) return dataUrl.length;
  const b64 = dataUrl.slice(comma + 1);
  return Math.ceil((b64.length * 3) / 4);
}

async function prepareAvatarDataUrl(file: File): Promise<string> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error('Bitte lade ein JPG-, PNG- oder WebP-Bild hoch.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Die Datei ist zu groß (max. 10 MB).');
  }

  const bitmap =
    typeof createImageBitmap === 'function'
      ? await createImageBitmap(file)
      : await new Promise<HTMLImageElement>((resolve, reject) => {
          const url = URL.createObjectURL(file);
          const img = new Image();
          img.onload = () => {
            URL.revokeObjectURL(url);
            resolve(img);
          };
          img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('Bild konnte nicht gelesen werden.'));
          };
          img.src = url;
        });

  try {
    const srcW = bitmap.width;
    const srcH = bitmap.height;
    if (!srcW || !srcH) {
      throw new Error('Ungültige Bildabmessungen.');
    }
    const side = Math.min(srcW, srcH);
    const sx = Math.floor((srcW - side) / 2);
    const sy = Math.floor((srcH - side) / 2);

    const canvas = document.createElement('canvas');
    const targetSize = 256;
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas wird von diesem Browser nicht unterstützt.');
    }
    ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, targetSize, targetSize);

    for (const quality of [0.86, 0.72, 0.56]) {
      const candidate = canvas.toDataURL('image/jpeg', quality);
      if (estimateDataUrlBytes(candidate) <= MAX_AVATAR_BYTES) {
        return candidate;
      }
    }
    throw new Error('Das Bild ist auch komprimiert zu groß. Bitte wähle ein anderes Foto.');
  } finally {
    if ('close' in bitmap && typeof bitmap.close === 'function') {
      bitmap.close();
    }
  }
}

async function parseJsonSafe(res: Response): Promise<Record<string, unknown>> {
  try {
    const data = await res.json();
    return data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function useAuthAndSocial() {
  // Session token stays strictly in React memory; persistence across reloads relies on HttpOnly cookie.
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [account, setAccount] = useState<AccountPublic | null>(null);
  const [social, setSocial] = useState<SocialSnapshot>(EMPTY_SOCIAL);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const tokenRef = useRef<string | null>(null);
  tokenRef.current = authToken;
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const clearError = useCallback(() => setAuthError(null), []);

  const buildHeaders = useCallback((isPost: boolean): Record<string, string> => {
    const headers: Record<string, string> = {};
    if (isPost) {
      headers['Content-Type'] = 'application/json';
      headers['X-Requested-With'] = 'XMLHttpRequest';
    }
    if (tokenRef.current) {
      headers['Authorization'] = `Bearer ${tokenRef.current}`;
    }
    return headers;
  }, []);

  const apiGet = useCallback(
    async (path: string) => {
      const res = await fetch(apiUrl(path), {
        method: 'GET',
        credentials: 'include',
        headers: buildHeaders(false),
        cache: 'no-store',
      });
      const json = await parseJsonSafe(res);
      return { status: res.status, ok: res.ok, json };
    },
    [buildHeaders]
  );

  const apiPost = useCallback(
    async (path: string, body: Record<string, unknown>) => {
      const res = await fetch(apiUrl(path), {
        method: 'POST',
        credentials: 'include',
        headers: buildHeaders(true),
        body: JSON.stringify(body),
      });
      const json = await parseJsonSafe(res);
      return { status: res.status, ok: res.ok, json };
    },
    [buildHeaders]
  );

  const refreshSocial = useCallback(async (): Promise<SocialSnapshot | null> => {
    try {
      const { json } = await apiGet('/api/social?action=snapshot');
      if (json.ok && json.social && typeof json.social === 'object') {
        const snap = json.social as SocialSnapshot;
        if (mountedRef.current) setSocial(snap);
        return snap;
      }
      return null;
    } catch {
      return null;
    }
  }, [apiGet]);

  const refreshMe = useCallback(async (): Promise<AccountPublic | null> => {
    try {
      const { json } = await apiGet('/api/auth?action=me');
      if (!mountedRef.current) return null;
      if (json.ok && json.account && typeof json.account === 'object') {
        const acc = json.account as AccountPublic;
        const tok = typeof json.authToken === 'string' && json.authToken ? json.authToken : tokenRef.current;
        setAccount(acc);
        if (tok) setAuthToken(tok);
        return acc;
      }
      setAccount(null);
      setAuthToken(null);
      setSocial(EMPTY_SOCIAL);
      return null;
    } catch {
      return null;
    }
  }, [apiGet]);

  // Restore session from HttpOnly cookie on initial load
  useEffect(() => {
    let active = true;
    setAuthLoading(true);
    void (async () => {
      const acc = await refreshMe();
      if (acc && active) {
        await refreshSocial();
      }
      if (active && mountedRef.current) {
        setAuthLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshMe, refreshSocial]);

  // Keep incoming friend requests & room invites fresh while signed in
  useEffect(() => {
    if (!account) return;
    const onFocus = () => {
      if (document.visibilityState === 'visible') {
        void refreshSocial();
      }
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshSocial();
      }
    }, 25_000);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [account?.id, refreshSocial]);

  const register = useCallback(
    async (
      username: string,
      password: string,
      displayName?: string
    ): Promise<ActionResult<AccountPublic>> => {
      setAuthError(null);
      try {
        const { json } = await apiPost('/api/auth', {
          action: 'register',
          username,
          password,
          displayName,
        });
        if (!json.ok || !json.account) {
          const msg = String(json.error || 'Registrierung fehlgeschlagen.');
          if (mountedRef.current) setAuthError(msg);
          return { ok: false, error: msg };
        }
        const acc = json.account as AccountPublic;
        const tok = typeof json.authToken === 'string' ? json.authToken : null;
        if (mountedRef.current) {
          setAuthToken(tok);
          setAccount(acc);
          setSocial(EMPTY_SOCIAL);
        }
        void refreshSocial();
        return { ok: true, data: acc };
      } catch {
        const msg = 'Verbindung zum Server fehlgeschlagen.';
        if (mountedRef.current) setAuthError(msg);
        return { ok: false, error: msg };
      }
    },
    [apiPost, refreshSocial]
  );

  const login = useCallback(
    async (username: string, password: string): Promise<ActionResult<AccountPublic>> => {
      setAuthError(null);
      try {
        const { json } = await apiPost('/api/auth', {
          action: 'login',
          username,
          password,
        });
        if (!json.ok || !json.account) {
          const msg = String(json.error || 'Anmeldung fehlgeschlagen.');
          if (mountedRef.current) setAuthError(msg);
          return { ok: false, error: msg };
        }
        const acc = json.account as AccountPublic;
        const tok = typeof json.authToken === 'string' ? json.authToken : null;
        if (mountedRef.current) {
          setAuthToken(tok);
          setAccount(acc);
        }
        void refreshSocial();
        return { ok: true, data: acc };
      } catch {
        const msg = 'Verbindung zum Server fehlgeschlagen.';
        if (mountedRef.current) setAuthError(msg);
        return { ok: false, error: msg };
      }
    },
    [apiPost, refreshSocial]
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await apiPost('/api/auth', { action: 'logout' });
    } catch {
      // ignore network error on logout
    }
    if (mountedRef.current) {
      setAuthToken(null);
      setAccount(null);
      setSocial(EMPTY_SOCIAL);
      setAuthError(null);
    }
  }, [apiPost]);

  const deleteAccount = useCallback(
    async (password: string): Promise<ActionResult<null>> => {
      try {
        const { json } = await apiPost('/api/auth', { action: 'delete_account', password });
        if (!json.ok) {
          return { ok: false, error: String(json.error || 'Konto konnte nicht gelöscht werden.') };
        }
        if (mountedRef.current) {
          setAuthToken(null);
          setAccount(null);
          setSocial(EMPTY_SOCIAL);
          setAuthError(null);
        }
        return { ok: true, data: null };
      } catch {
        return { ok: false, error: 'Verbindung zum Server fehlgeschlagen.' };
      }
    },
    [apiPost]
  );

  const updateProfile = useCallback(
    async (patch: ProfileUpdatePatch): Promise<ActionResult<AccountPublic>> => {
      try {
        const { json } = await apiPost('/api/auth', { action: 'update_profile', ...patch });
        if (!json.ok || !json.account) {
          return { ok: false, error: String(json.error || 'Profil konnte nicht gespeichert werden.') };
        }
        const acc = json.account as AccountPublic;
        if (mountedRef.current) setAccount(acc);
        return { ok: true, data: acc };
      } catch {
        return { ok: false, error: 'Verbindung zum Server fehlgeschlagen.' };
      }
    },
    [apiPost]
  );

  const uploadAvatarFile = useCallback(
    async (file: File): Promise<ActionResult<AccountPublic>> => {
      try {
        const dataUrl = await prepareAvatarDataUrl(file);
        const { json } = await apiPost('/api/auth', { action: 'upload_avatar', dataUrl });
        if (!json.ok || !json.account) {
          return { ok: false, error: String(json.error || 'Profilbild-Upload fehlgeschlagen.') };
        }
        const acc = json.account as AccountPublic;
        if (mountedRef.current) setAccount(acc);
        return { ok: true, data: acc };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Profilbild-Upload fehlgeschlagen.';
        return { ok: false, error: msg };
      }
    },
    [apiPost]
  );

  const removeAvatar = useCallback(async (): Promise<ActionResult<AccountPublic>> => {
    try {
      const { json } = await apiPost('/api/auth', { action: 'remove_avatar' });
      if (!json.ok || !json.account) {
        return { ok: false, error: String(json.error || 'Profilbild konnte nicht entfernt werden.') };
      }
      const acc = json.account as AccountPublic;
      if (mountedRef.current) setAccount(acc);
      return { ok: true, data: acc };
    } catch {
      return { ok: false, error: 'Verbindung zum Server fehlgeschlagen.' };
    }
  }, [apiPost]);

  const scratchTicket = useCallback(
    async (
      ticketId: string
    ): Promise<ActionResult<{ ticket: ScratchTicket; reward: RewardDefinition | null }>> => {
      try {
        const { json } = await apiPost('/api/auth', { action: 'scratch_ticket', ticketId });
        if (!json.ok || !json.account || !json.ticket) {
          return { ok: false, error: String(json.error || 'Rubbellos konnte nicht geöffnet werden.') };
        }
        if (mountedRef.current) setAccount(json.account as AccountPublic);
        return {
          ok: true,
          data: {
            ticket: json.ticket as ScratchTicket,
            reward: (json.reward as RewardDefinition | null) ?? null,
          },
        };
      } catch {
        return { ok: false, error: 'Verbindung zum Server fehlgeschlagen.' };
      }
    },
    [apiPost]
  );

  const spinWheel = useCallback(async (): Promise<ActionResult<WheelSpinResult>> => {
    try {
      const { json } = await apiPost('/api/auth', { action: 'spin_wheel' });
      if (!json.ok || !json.account || typeof json.wedgeIndex !== 'number') {
        return { ok: false, error: String(json.error || 'Glücksrad konnte nicht gedreht werden.') };
      }
      const result: WheelSpinResult = {
        wedgeIndex: json.wedgeIndex,
        wedge: json.wedge as WheelSpinResult['wedge'],
        reward: (json.reward as RewardDefinition | null) ?? null,
        xpGained: Number(json.xpGained ?? 0),
        pearlsGained: Number(json.pearlsGained ?? 0),
        ticketsGained: Number(json.ticketsGained ?? 0),
        bonusStarsGained: Number(json.bonusStarsGained ?? 0),
        streakBonusTicket: Boolean(json.streakBonusTicket),
        wheelStreak: Number(json.wheelStreak ?? 1),
        account: json.account as AccountPublic,
      };
      if (mountedRef.current) setAccount(result.account);
      return { ok: true, data: result };
    } catch {
      return { ok: false, error: 'Verbindung zum Server fehlgeschlagen.' };
    }
  }, [apiPost]);

  const playShellGame = useCallback(
    async (pickedIndex: number): Promise<ActionResult<ShellGameResult>> => {
      try {
        const { json } = await apiPost('/api/auth', { action: 'play_shell_game', pickedIndex });
        if (!json.ok || !json.account || !Array.isArray(json.shells) || !json.picked) {
          return { ok: false, error: String(json.error || 'Muschel-Tauchen fehlgeschlagen.') };
        }
        const result: ShellGameResult = {
          pickedIndex: Number(json.pickedIndex ?? pickedIndex),
          shells: json.shells as ShellGameResult['shells'],
          picked: json.picked as ShellGameResult['picked'],
          pearlsGained: Number(json.pearlsGained ?? 0),
          ticketsGained: Number(json.ticketsGained ?? 0),
          reward: (json.reward as RewardDefinition | null) ?? null,
          account: json.account as AccountPublic,
        };
        if (mountedRef.current) setAccount(result.account);
        return { ok: true, data: result };
      } catch {
        return { ok: false, error: 'Verbindung zum Server fehlgeschlagen.' };
      }
    },
    [apiPost]
  );

  const openChest = useCallback(
    async (tier: ChestTierId): Promise<ActionResult<ChestOpenResult>> => {
      try {
        const { json } = await apiPost('/api/auth', { action: 'open_chest', tier });
        if (!json.ok || !json.account || !json.kind) {
          return { ok: false, error: String(json.error || 'Truhe konnte nicht geöffnet werden.') };
        }
        const result: ChestOpenResult = {
          tier: (json.tier as ChestTierId) ?? tier,
          cost: Number(json.cost ?? 0),
          kind: json.kind as ChestOpenResult['kind'],
          label: String(json.label ?? ''),
          reward: (json.reward as RewardDefinition | null) ?? null,
          ticketsGained: Number(json.ticketsGained ?? 0),
          pearlsGained: Number(json.pearlsGained ?? 0),
          xpGained: Number(json.xpGained ?? 0),
          duplicateFallback: Boolean(json.duplicateFallback),
          account: json.account as AccountPublic,
        };
        if (mountedRef.current) setAccount(result.account);
        return { ok: true, data: result };
      } catch {
        return { ok: false, error: 'Verbindung zum Server fehlgeschlagen.' };
      }
    },
    [apiPost]
  );

  const buyScratchTicket = useCallback(async (): Promise<ActionResult<AccountPublic>> => {
    try {
      const { json } = await apiPost('/api/auth', { action: 'buy_ticket' });
      if (!json.ok || !json.account) {
        return { ok: false, error: String(json.error || 'Rubbellos konnte nicht gekauft werden.') };
      }
      const acc = json.account as AccountPublic;
      if (mountedRef.current) setAccount(acc);
      return { ok: true, data: acc };
    } catch {
      return { ok: false, error: 'Verbindung zum Server fehlgeschlagen.' };
    }
  }, [apiPost]);

  const claimQuest = useCallback(
    async (
      questId: string
    ): Promise<ActionResult<{ xpGained: number; ticketsGained: number; pearlsGained: number }>> => {
      try {
        const { json } = await apiPost('/api/auth', { action: 'claim_quest', questId });
        if (!json.ok || !json.account) {
          return { ok: false, error: String(json.error || 'Quest konnte nicht abgeholt werden.') };
        }
        if (mountedRef.current) setAccount(json.account as AccountPublic);
        return {
          ok: true,
          data: {
            xpGained: Number(json.xpGained ?? 0),
            ticketsGained: Number(json.ticketsGained ?? 0),
            pearlsGained: Number(json.pearlsGained ?? 0),
          },
        };
      } catch {
        return { ok: false, error: 'Verbindung zum Server fehlgeschlagen.' };
      }
    },
    [apiPost]
  );

  const claimBattlePassTier = useCallback(
    async (
      tier: number
    ): Promise<ActionResult<{ reward: RewardDefinition | null; ticketsGained: number }>> => {
      try {
        const { json } = await apiPost('/api/auth', { action: 'claim_battle_pass', tier });
        if (!json.ok || !json.account) {
          return { ok: false, error: String(json.error || 'Belohnung konnte nicht abgeholt werden.') };
        }
        if (mountedRef.current) setAccount(json.account as AccountPublic);
        return {
          ok: true,
          data: {
            reward: (json.reward as RewardDefinition | null) ?? null,
            ticketsGained: Number(json.ticketsGained ?? 0),
          },
        };
      } catch {
        return { ok: false, error: 'Verbindung zum Server fehlgeschlagen.' };
      }
    },
    [apiPost]
  );

  const searchUsers = useCallback(
    async (query: string): Promise<ActionResult<UserMiniProfile[]>> => {
      try {
        const encoded = encodeURIComponent(query.trim());
        const { json } = await apiGet(`/api/social?action=search&q=${encoded}`);
        if (!json.ok) {
          return { ok: false, error: String(json.error || 'Suche fehlgeschlagen.') };
        }
        return { ok: true, data: Array.isArray(json.users) ? (json.users as UserMiniProfile[]) : [] };
      } catch {
        return { ok: false, error: 'Verbindung zum Server fehlgeschlagen.' };
      }
    },
    [apiGet]
  );

  const sendFriendRequest = useCallback(
    async (target: { targetUserId?: string; username?: string }): Promise<ActionResult<SocialSnapshot>> => {
      try {
        const { json } = await apiPost('/api/social', { action: 'send_request', ...target });
        if (!json.ok || !json.social) {
          return { ok: false, error: String(json.error || 'Anfrage konnte nicht gesendet werden.') };
        }
        const snap = json.social as SocialSnapshot;
        if (mountedRef.current) setSocial(snap);
        return { ok: true, data: snap };
      } catch {
        return { ok: false, error: 'Verbindung zum Server fehlgeschlagen.' };
      }
    },
    [apiPost]
  );

  const respondFriendRequest = useCallback(
    async (requestId: string, accept: boolean): Promise<ActionResult<SocialSnapshot>> => {
      try {
        const { json } = await apiPost('/api/social', {
          action: 'respond_request',
          requestId,
          accept,
        });
        if (!json.ok || !json.social) {
          return { ok: false, error: String(json.error || 'Aktion fehlgeschlagen.') };
        }
        const snap = json.social as SocialSnapshot;
        if (mountedRef.current) setSocial(snap);
        if (accept) void refreshMe();
        return { ok: true, data: snap };
      } catch {
        return { ok: false, error: 'Verbindung zum Server fehlgeschlagen.' };
      }
    },
    [apiPost, refreshMe]
  );

  const cancelFriendRequest = useCallback(
    async (requestId: string): Promise<ActionResult<SocialSnapshot>> => {
      try {
        const { json } = await apiPost('/api/social', { action: 'cancel_request', requestId });
        if (!json.ok || !json.social) {
          return { ok: false, error: String(json.error || 'Anfrage konnte nicht abgebrochen werden.') };
        }
        const snap = json.social as SocialSnapshot;
        if (mountedRef.current) setSocial(snap);
        return { ok: true, data: snap };
      } catch {
        return { ok: false, error: 'Verbindung zum Server fehlgeschlagen.' };
      }
    },
    [apiPost]
  );

  const removeFriend = useCallback(
    async (friendId: string): Promise<ActionResult<SocialSnapshot>> => {
      try {
        const { json } = await apiPost('/api/social', { action: 'remove_friend', friendId });
        if (!json.ok || !json.social) {
          return { ok: false, error: String(json.error || 'Freund konnte nicht entfernt werden.') };
        }
        const snap = json.social as SocialSnapshot;
        if (mountedRef.current) setSocial(snap);
        return { ok: true, data: snap };
      } catch {
        return { ok: false, error: 'Verbindung zum Server fehlgeschlagen.' };
      }
    },
    [apiPost]
  );

  const sendInvite = useCallback(
    async (
      toUserId: string,
      roomCode: string,
      kind: RoomInviteKind
    ): Promise<ActionResult<{ inviteId: string }>> => {
      try {
        const { json } = await apiPost('/api/social', {
          action: 'send_invite',
          toUserId,
          roomCode,
          kind,
        });
        if (!json.ok) {
          return { ok: false, error: String(json.error || 'Einladung fehlgeschlagen.') };
        }
        return { ok: true, data: { inviteId: String(json.inviteId || '') } };
      } catch {
        return { ok: false, error: 'Verbindung zum Server fehlgeschlagen.' };
      }
    },
    [apiPost]
  );

  const respondInvite = useCallback(
    async (
      inviteId: string,
      accept: boolean
    ): Promise<ActionResult<{ roomCode?: string }>> => {
      try {
        const { json } = await apiPost('/api/social', {
          action: 'respond_invite',
          inviteId,
          accept,
        });
        if (json.social && typeof json.social === 'object' && mountedRef.current) {
          setSocial(json.social as SocialSnapshot);
        }
        if (!json.ok) {
          return { ok: false, error: String(json.error || 'Einladung ungültig.') };
        }
        return {
          ok: true,
          data: { roomCode: typeof json.roomCode === 'string' ? json.roomCode : undefined },
        };
      } catch {
        return { ok: false, error: 'Verbindung zum Server fehlgeschlagen.' };
      }
    },
    [apiPost]
  );

  const pendingCount = social.incomingRequests.length + social.incomingInvites.length;

  return {
    authToken,
    account,
    social,
    authLoading,
    authError,
    pendingCount,
    clearError,
    register,
    login,
    logout,
    deleteAccount,
    refreshMe,
    refreshSocial,
    updateProfile,
    uploadAvatarFile,
    removeAvatar,
    searchUsers,
    sendFriendRequest,
    respondFriendRequest,
    cancelFriendRequest,
    removeFriend,
    sendInvite,
    respondInvite,
    scratchTicket,
    spinWheel,
    playShellGame,
    openChest,
    buyScratchTicket,
    claimQuest,
    claimBattlePassTier,
  };
}

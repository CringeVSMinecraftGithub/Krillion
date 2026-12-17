import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AccountPublic,
  AvatarAnimationId,
  AvatarFrameId,
  AvatarId,
  PetId,
  PlayerQuestState,
  RewardDefinition,
  RoomInviteKind,
  SocialSnapshot,
  UserMiniProfile,
  WheelSpinResult,
} from '../shared/types.ts';
import { apiUrl } from '../utils/api.ts';

export type UserSearchMatch = UserMiniProfile & {
  relation: 'none' | 'friend' | 'outgoing' | 'incoming';
};

export interface ProfileUpdatePatch {
  displayName?: string;
  color?: string;
  avatar?: AvatarId;
  useCustomAvatar?: boolean;
  equippedPet?: PetId | null;
  avatarAnimation?: AvatarAnimationId | null;
  avatarFrame?: AvatarFrameId | null;
  showLevelInGame?: boolean;
}

export interface ActionResult<T = unknown> {
  ok: boolean;
  error?: string;
  data?: T;
}

async function parseJsonSafe<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

async function loadImageSource(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => bitmap.close(),
    };
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Bild konnte nicht geladen werden.'));
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

async function resizeAvatarToJpegBase64(file: File): Promise<string> {
  const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
  if (file.type && !allowedTypes.has(file.type)) {
    throw new Error('Bitte wähle ein JPG-, PNG- oder WebP-Bild aus.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Die Bilddatei ist zu groß (max. 10 MB).');
  }

  const loaded = await loadImageSource(file);
  try {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Bildverarbeitung im Browser nicht verfügbar.');

    // Center-crop square
    const minSide = Math.min(loaded.width, loaded.height);
    const sx = Math.max(0, (loaded.width - minSide) / 2);
    const sy = Math.max(0, (loaded.height - minSide) / 2);
    ctx.fillStyle = '#050814';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(loaded.source, sx, sy, minSide, minSide, 0, 0, size, size);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Bild konnte nicht kodiert werden.'))),
        'image/jpeg',
        0.84
      );
    });
    if (blob.size > 195_000) {
      throw new Error('Das Bild ist nach der Komprimierung noch zu groß.');
    }
    const buf = await blob.arrayBuffer();
    return arrayBufferToBase64(buf);
  } finally {
    loaded.cleanup();
  }
}

export function useAuthAndSocial() {
  // Security: Keep session token strictly in React memory (never localStorage/sessionStorage).
  const [authToken, setAuthToken] = useState<string | null>(null);
  const authTokenRef = useRef<string | null>(null);
  const [account, setAccount] = useState<AccountPublic | null>(null);
  const [social, setSocial] = useState<SocialSnapshot | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const setTokenSync = useCallback((token: string | null) => {
    authTokenRef.current = token;
    setAuthToken(token);
  }, []);

  const clearError = useCallback(() => setAuthError(null), []);

  const authHeaders = useCallback((tokenOverride?: string | null): Record<string, string> => {
    const t = tokenOverride !== undefined ? tokenOverride : authTokenRef.current;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (t) headers.Authorization = `Bearer ${t}`;
    return headers;
  }, []);

  const handleUnauthorized = useCallback(() => {
    setTokenSync(null);
    setAccount(null);
    setSocial(null);
  }, [setTokenSync]);

  const refreshSocial = useCallback(
    async (tokenOverride?: string | null): Promise<SocialSnapshot | null> => {
      const t = tokenOverride !== undefined ? tokenOverride : authTokenRef.current;
      if (!t) return null;
      try {
        const res = await fetch(apiUrl('/api/social'), {
          method: 'GET',
          cache: 'no-store',
          headers: { Authorization: `Bearer ${t}` },
        });
        if (res.status === 401) {
          handleUnauthorized();
          return null;
        }
        const data = await parseJsonSafe<{ snapshot?: SocialSnapshot }>(res);
        if (res.ok && data?.snapshot) {
          setSocial(data.snapshot);
          return data.snapshot;
        }
      } catch {
        // Ignore transient network hiccups
      }
      return null;
    },
    [handleUnauthorized]
  );

  const refreshMe = useCallback(
    async (tokenOverride?: string | null): Promise<AccountPublic | null> => {
      const t = tokenOverride !== undefined ? tokenOverride : authTokenRef.current;
      if (!t) return null;
      try {
        const res = await fetch(apiUrl('/api/auth'), {
          method: 'GET',
          cache: 'no-store',
          headers: { Authorization: `Bearer ${t}` },
        });
        if (res.status === 401) {
          handleUnauthorized();
          return null;
        }
        const data = await parseJsonSafe<{ account?: AccountPublic }>(res);
        if (res.ok && data?.account) {
          setAccount(data.account);
          return data.account;
        }
      } catch {
        // Ignore transient network hiccups
      }
      return null;
    },
    [handleUnauthorized]
  );

  // Poll social snapshot every 10s while signed in and visible
  useEffect(() => {
    if (!authToken) return;
    const id = window.setInterval(() => {
      if (!document.hidden && authTokenRef.current) {
        void refreshSocial();
      }
    }, 10_000);
    return () => window.clearInterval(id);
  }, [authToken, refreshSocial]);

  const register = useCallback(
    async (username: string, password: string, displayName?: string): Promise<ActionResult<AccountPublic>> => {
      setAuthLoading(true);
      setAuthError(null);
      try {
        const res = await fetch(apiUrl('/api/auth'), {
          method: 'POST',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'register',
            username: username.trim(),
            password,
            ...(displayName?.trim() ? { displayName: displayName.trim() } : {}),
          }),
        });
        const data = await parseJsonSafe<{ token?: string; account?: AccountPublic; error?: string }>(res);
        if (!res.ok || !data?.token || !data?.account) {
          const msg = data?.error || 'Registrierung fehlgeschlagen.';
          setAuthError(msg);
          return { ok: false, error: msg };
        }
        setTokenSync(data.token);
        setAccount(data.account);
        void refreshSocial(data.token);
        return { ok: true, data: data.account };
      } catch {
        const msg = 'Server nicht erreichbar.';
        setAuthError(msg);
        return { ok: false, error: msg };
      } finally {
        setAuthLoading(false);
      }
    },
    [refreshSocial, setTokenSync]
  );

  const login = useCallback(
    async (username: string, password: string): Promise<ActionResult<AccountPublic>> => {
      setAuthLoading(true);
      setAuthError(null);
      try {
        const res = await fetch(apiUrl('/api/auth'), {
          method: 'POST',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'login',
            username: username.trim(),
            password,
          }),
        });
        const data = await parseJsonSafe<{ token?: string; account?: AccountPublic; error?: string }>(res);
        if (!res.ok || !data?.token || !data?.account) {
          const msg = data?.error || 'Anmeldung fehlgeschlagen.';
          setAuthError(msg);
          return { ok: false, error: msg };
        }
        setTokenSync(data.token);
        setAccount(data.account);
        void refreshSocial(data.token);
        return { ok: true, data: data.account };
      } catch {
        const msg = 'Server nicht erreichbar.';
        setAuthError(msg);
        return { ok: false, error: msg };
      } finally {
        setAuthLoading(false);
      }
    },
    [refreshSocial, setTokenSync]
  );

  const logout = useCallback(async () => {
    const t = authTokenRef.current;
    handleUnauthorized();
    setAuthError(null);
    if (!t) return;
    try {
      await fetch(apiUrl('/api/auth'), {
        method: 'POST',
        cache: 'no-store',
        headers: authHeaders(t),
        body: JSON.stringify({ action: 'logout' }),
      });
    } catch {
      // Already cleared locally
    }
  }, [authHeaders, handleUnauthorized]);

  const deleteAccount = useCallback(
    async (password: string): Promise<ActionResult> => {
      if (!authTokenRef.current) return { ok: false, error: 'Bitte melde dich zuerst an.' };
      try {
        const res = await fetch(apiUrl('/api/auth'), {
          method: 'POST',
          cache: 'no-store',
          headers: authHeaders(),
          body: JSON.stringify({ action: 'delete_account', password }),
        });
        if (res.status === 401) {
          const data = await parseJsonSafe<{ error?: string }>(res);
          const msg = data?.error || 'Passwort ist falsch.';
          if (msg.toLowerCase().includes('zuerst an')) {
            handleUnauthorized();
          }
          return { ok: false, error: msg };
        }
        const data = await parseJsonSafe<{ ok?: boolean; error?: string }>(res);
        if (!res.ok || !data?.ok) {
          return { ok: false, error: data?.error || 'Konto konnte nicht gelöscht werden.' };
        }
        handleUnauthorized();
        setAuthError(null);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Server nicht erreichbar.' };
      }
    },
    [authHeaders, handleUnauthorized]
  );

  const updateProfile = useCallback(
    async (patch: ProfileUpdatePatch): Promise<ActionResult<AccountPublic>> => {
      if (!authTokenRef.current) return { ok: false, error: 'Bitte melde dich zuerst an.' };
      try {
        const res = await fetch(apiUrl('/api/auth'), {
          method: 'POST',
          cache: 'no-store',
          headers: authHeaders(),
          body: JSON.stringify({ action: 'update_profile', ...patch }),
        });
        if (res.status === 401) {
          handleUnauthorized();
          return { ok: false, error: 'Sitzung abgelaufen.' };
        }
        const data = await parseJsonSafe<{ account?: AccountPublic; error?: string }>(res);
        if (!res.ok || !data?.account) {
          return { ok: false, error: data?.error || 'Profil konnte nicht gespeichert werden.' };
        }
        setAccount(data.account);
        return { ok: true, data: data.account };
      } catch {
        return { ok: false, error: 'Server nicht erreichbar.' };
      }
    },
    [authHeaders, handleUnauthorized]
  );

  const uploadAvatarFile = useCallback(
    async (file: File): Promise<ActionResult<AccountPublic>> => {
      if (!authTokenRef.current) return { ok: false, error: 'Bitte melde dich zuerst an.' };
      try {
        const imageBase64 = await resizeAvatarToJpegBase64(file);
        const res = await fetch(apiUrl('/api/auth'), {
          method: 'POST',
          cache: 'no-store',
          headers: authHeaders(),
          body: JSON.stringify({ action: 'update_avatar', imageBase64 }),
        });
        if (res.status === 401) {
          handleUnauthorized();
          return { ok: false, error: 'Sitzung abgelaufen.' };
        }
        const data = await parseJsonSafe<{ account?: AccountPublic; error?: string }>(res);
        if (!res.ok || !data?.account) {
          return { ok: false, error: data?.error || 'Profilbild konnte nicht gespeichert werden.' };
        }
        setAccount(data.account);
        return { ok: true, data: data.account };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Profilbild konnte nicht verarbeitet werden.',
        };
      }
    },
    [authHeaders, handleUnauthorized]
  );

  const removeAvatar = useCallback(async (): Promise<ActionResult<AccountPublic>> => {
    if (!authTokenRef.current) return { ok: false, error: 'Bitte melde dich zuerst an.' };
    try {
      const res = await fetch(apiUrl('/api/auth'), {
        method: 'POST',
        cache: 'no-store',
        headers: authHeaders(),
        body: JSON.stringify({ action: 'remove_avatar' }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return { ok: false, error: 'Sitzung abgelaufen.' };
      }
      const data = await parseJsonSafe<{ account?: AccountPublic; error?: string }>(res);
      if (!res.ok || !data?.account) {
        return { ok: false, error: data?.error || 'Profilbild konnte nicht entfernt werden.' };
      }
      setAccount(data.account);
      return { ok: true, data: data.account };
    } catch {
      return { ok: false, error: 'Server nicht erreichbar.' };
    }
  }, [authHeaders, handleUnauthorized]);

  const searchUsers = useCallback(
    async (query: string): Promise<UserSearchMatch[]> => {
      const t = authTokenRef.current;
      const clean = query.trim();
      if (!t || clean.length < 2) return [];
      try {
        const res = await fetch(
          apiUrl(`/api/social?search=${encodeURIComponent(clean)}`),
          {
            method: 'GET',
            cache: 'no-store',
            headers: { Authorization: `Bearer ${t}` },
          }
        );
        if (res.status === 401) {
          handleUnauthorized();
          return [];
        }
        const data = await parseJsonSafe<{ results?: UserSearchMatch[] }>(res);
        return res.ok && Array.isArray(data?.results) ? data.results : [];
      } catch {
        return [];
      }
    },
    [handleUnauthorized]
  );

  const postSocial = useCallback(
    async <T extends { snapshot?: SocialSnapshot; account?: AccountPublic; error?: string }>(
      payload: Record<string, unknown>,
      fallbackError: string
    ): Promise<ActionResult<T>> => {
      if (!authTokenRef.current) return { ok: false, error: 'Bitte melde dich zuerst an.' };
      try {
        const res = await fetch(apiUrl('/api/social'), {
          method: 'POST',
          cache: 'no-store',
          headers: authHeaders(),
          body: JSON.stringify(payload),
        });
        if (res.status === 401) {
          handleUnauthorized();
          return { ok: false, error: 'Sitzung abgelaufen.' };
        }
        const data = await parseJsonSafe<T>(res);
        if (!res.ok || !data) {
          return { ok: false, error: data?.error || fallbackError };
        }
        if (data.snapshot) setSocial(data.snapshot);
        if (data.account) setAccount(data.account);
        return { ok: true, data };
      } catch {
        return { ok: false, error: 'Server nicht erreichbar.' };
      }
    },
    [authHeaders, handleUnauthorized]
  );

  const sendFriendRequest = useCallback(
    (target: string) =>
      postSocial({ action: 'friend_request', target }, 'Freundschaftsanfrage fehlgeschlagen.'),
    [postSocial]
  );

  const respondFriendRequest = useCallback(
    (fromUserId: string, accept: boolean) =>
      postSocial(
        { action: 'friend_respond', fromUserId, accept },
        'Antwort auf Anfrage fehlgeschlagen.'
      ),
    [postSocial]
  );

  const cancelFriendRequest = useCallback(
    (toUserId: string) =>
      postSocial({ action: 'friend_cancel', toUserId }, 'Anfrage konnte nicht abgebrochen werden.'),
    [postSocial]
  );

  const removeFriend = useCallback(
    (friendId: string) =>
      postSocial({ action: 'friend_remove', friendId }, 'Freund konnte nicht entfernt werden.'),
    [postSocial]
  );

  const sendInvite = useCallback(
    (toUserId: string, roomCode: string, kind: RoomInviteKind) =>
      postSocial(
        { action: 'send_invite', toUserId, roomCode, kind },
        'Einladung konnte nicht gesendet werden.'
      ),
    [postSocial]
  );

  const respondInvite = useCallback(
    async (inviteId: string, accept: boolean): Promise<ActionResult<{ roomCode?: string }>> => {
      const res = await postSocial<{
        roomCode?: string;
        snapshot?: SocialSnapshot;
        error?: string;
      }>({ action: 'invite_respond', inviteId, accept }, 'Einladung konnte nicht verarbeitet werden.');
      if (!res.ok) return { ok: false, error: res.error };
      return { ok: true, data: { roomCode: res.data?.roomCode } };
    },
    [postSocial]
  );

  const scratchTicket = useCallback(
    async (
      ticketId: string
    ): Promise<{ ok: boolean; reward?: RewardDefinition | null; bonusStar?: boolean; error?: string }> => {
      const res = await postSocial<{
        reward?: RewardDefinition | null;
        bonusStar?: boolean;
        account?: AccountPublic;
        error?: string;
      }>({ action: 'scratch_ticket', ticketId }, 'Rubbellos konnte nicht geöffnet werden.');
      if (!res.ok) return { ok: false, error: res.error };
      return {
        ok: true,
        reward: res.data?.reward ?? null,
        bonusStar: Boolean(res.data?.bonusStar),
      };
    },
    [postSocial]
  );

  const spinWheel = useCallback(async (): Promise<ActionResult<WheelSpinResult>> => {
    const res = await postSocial<WheelSpinResult & { error?: string }>(
      { action: 'spin_wheel' },
      'Glücksrad konnte nicht gedreht werden.'
    );
    if (!res.ok || !res.data) return { ok: false, error: res.error };
    return { ok: true, data: res.data };
  }, [postSocial]);

  const claimQuest = useCallback(
    async (
      questId: string
    ): Promise<ActionResult<{ quest: PlayerQuestState; xpGained: number; ticketsGained: number }>> => {
      const res = await postSocial<{
        quest: PlayerQuestState;
        xpGained: number;
        ticketsGained: number;
        account?: AccountPublic;
        error?: string;
      }>({ action: 'claim_quest', questId }, 'Quest-Belohnung konnte nicht abgeholt werden.');
      if (!res.ok || !res.data) return { ok: false, error: res.error };
      return {
        ok: true,
        data: {
          quest: res.data.quest,
          xpGained: res.data.xpGained,
          ticketsGained: res.data.ticketsGained,
        },
      };
    },
    [postSocial]
  );

  const claimBattlePassTier = useCallback(
    async (
      tier: number
    ): Promise<
      ActionResult<{
        tier: number;
        reward: RewardDefinition | null;
        ticketsGained: number;
        bonusStarsGained: number;
      }>
    > => {
      const res = await postSocial<{
        tier: number;
        reward: RewardDefinition | null;
        ticketsGained: number;
        bonusStarsGained: number;
        account?: AccountPublic;
        error?: string;
      }>({ action: 'claim_battle_pass', tier }, 'Battle-Pass-Stufe konnte nicht abgeholt werden.');
      if (!res.ok || !res.data) return { ok: false, error: res.error };
      return {
        ok: true,
        data: {
          tier: res.data.tier,
          reward: res.data.reward ?? null,
          ticketsGained: res.data.ticketsGained,
          bonusStarsGained: res.data.bonusStarsGained,
        },
      };
    },
    [postSocial]
  );

  const pendingCount =
    (social?.incomingRequests.length ?? 0) + (social?.incomingInvites.length ?? 0);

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
    claimQuest,
    claimBattlePassTier,
  };
}

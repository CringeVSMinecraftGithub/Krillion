import crypto from 'crypto';
import { customAlphabet } from 'nanoid';
import {
  ACHIEVEMENT_CATALOG,
  ACHIEVEMENT_XP_REWARD,
  BASE_AVATAR_SET,
  BATTLE_PASS_BY_TIER,
  BATTLE_PASS_SEASON_ID,
  REWARD_BY_ID,
  WHEEL_STREAK_BONUS_INTERVAL,
  computeLevelProgress,
  getActiveQuestDefinitions,
  getPreviousUtcDayKey,
  getUtcDayKey,
  hasUnlockedAnimation,
  hasUnlockedAvatar,
  hasUnlockedFrame,
  hasUnlockedPet,
  pickWeightedReward,
  pickWheelWedge,
  VALID_ANIMATION_IDS,
  VALID_FRAME_IDS,
  VALID_PET_IDS,
} from '../src/shared/progression.ts';
import {
  AVATAR_IDS,
  PLAYER_COLORS,
  type AccountPublic,
  type AccountStats,
  type AchievementId,
  type AvatarAnimationId,
  type AvatarFrameId,
  type AvatarId,
  type FriendRequestRecord,
  type FriendSummary,
  type H2HRecord,
  type PetId,
  type PlayerQuestState,
  type QuestMetric,
  type RewardDefinition,
  type RoomInviteKind,
  type RoomInviteRecord,
  type ScratchTicket,
  type SocialSnapshot,
  type TeamId,
  type UserMiniProfile,
  type WheelSpinResult,
} from '../src/shared/types.ts';
import {
  kvDel,
  kvGet,
  kvHDel,
  kvHGet,
  kvHGetAll,
  kvHSet,
  kvHSetNX,
  kvSet,
} from './storage.ts';

const generateUserId = customAlphabet('abcdefghjkmnpqrstuvwxyz23456789', 14);
const generateItemId = customAlphabet('abcdefghjkmnpqrstuvwxyz23456789', 10);

const USERNAME_RE = /^[a-zA-Z0-9äöüÄÖÜß._-]{3,20}$/;
const USER_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;
const QUEST_ID_RE = /^[a-zA-Z0-9_:-]{4,80}$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{16,128}$/;
const ROOM_CODE_RE = /^[A-Z0-9]{4,8}$/;
const BASE64_RE = /^[A-Za-z0-9+/=]+$/;
const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

const SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30 days
const INVITE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_AVATAR_BYTES = 200_000;
const MAX_STORED_TICKETS = 60;

const VALID_COLORS = new Set<string>(PLAYER_COLORS);
const VALID_AVATARS = new Set<string>(AVATAR_IDS);
const ALLOWED_AVATAR_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const KEY_USERS = 'kt:users';
const KEY_USERNAMES = 'kt:usernames';
const KEY_H2H = 'kt:h2h';
const keySession = (hash: string) => `kt:sess:${hash}`;
const keyAvatar = (userId: string) => `kt:avatar:${userId}`;
const keyFriends = (userId: string) => `kt:friends:${userId}`;
const keyFreqIn = (userId: string) => `kt:freq_in:${userId}`;
const keyFreqOut = (userId: string) => `kt:freq_out:${userId}`;
const keyInvites = (userId: string) => `kt:invites:${userId}`;
const keyClaims = (userId: string) => `kt:claims:${userId}`;

function cryptoRandomUnit(): number {
  return crypto.randomInt(0, 1_000_000) / 1_000_000;
}

interface AccountRecord {
  id: string;
  username: string;
  usernameLower: string;
  displayName: string;
  passwordHash: string;
  passwordSalt: string;
  color: string;
  avatar: AvatarId;
  avatarVersion?: number;
  useCustomAvatar: boolean;
  equippedPet?: PetId;
  avatarAnimation?: AvatarAnimationId;
  avatarFrame?: AvatarFrameId;
  unlockedRewards: string[];
  achievements: AchievementId[];
  scratchTickets: ScratchTicket[];
  bonusStars: number;
  xp: number;
  showLevelInGame: boolean;
  lastWheelSpinDay?: string;
  wheelStreak: number;
  quests: PlayerQuestState[];
  battlePassSeasonId: string;
  claimedBattlePassTiers: number[];
  stats: AccountStats;
  createdAt: number;
  updatedAt: number;
}

interface StoredH2H {
  aWins: number;
  bWins: number;
  matches: number;
  updatedAt: number;
}

interface StoredFriendRequest {
  id: string;
  fromUserId: string;
  toUserId: string;
  createdAt: number;
}

interface StoredInvite {
  id: string;
  roomCode: string;
  kind: RoomInviteKind;
  fromUserId: string;
  toUserId: string;
  createdAt: number;
  expiresAt: number;
}

export interface VerifiedAccountProfile {
  accountId: string;
  username: string;
  displayName: string;
  color: string;
  avatar: AvatarId;
  customAvatarUrl?: string;
  equippedPet?: PetId;
  avatarAnimation?: AvatarAnimationId;
  avatarFrame?: AvatarFrameId;
  level?: number;
  unlockedRewards: string[];
}

export interface ServiceResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
}

function defaultStats(): AccountStats {
  return {
    gamesPlayed: 0,
    gamesWon: 0,
    correctWords: 0,
    krillionHits: 0,
    bestStreak: 0,
    bestDepthMeters: 0,
    jokersUsed: 0,
    teamWins: 0,
    clutchSaves: 0,
    friendsCount: 0,
    wheelSpins: 0,
    questsCompleted: 0,
    ticketsScratched: 0,
  };
}

function sanitizeDisplayName(raw: string, fallback: string): string {
  const clean = raw.replace(/[\r\n\t<>]/g, '').trim().slice(0, 22);
  return clean || fallback;
}

function normalizeRecord(raw: AccountRecord): AccountRecord {
  const unlocked = Array.isArray(raw.unlockedRewards) ? raw.unlockedRewards : [];
  const avatar: AvatarId =
    typeof raw.avatar === 'string' && VALID_AVATARS.has(raw.avatar)
      ? (raw.avatar as AvatarId)
      : 'fish';
  const safeAvatar: AvatarId = hasUnlockedAvatar(unlocked, avatar) ? avatar : 'fish';
  const sameSeason = raw.battlePassSeasonId === BATTLE_PASS_SEASON_ID;
  const claimedTiers =
    sameSeason && Array.isArray(raw.claimedBattlePassTiers)
      ? Array.from(
          new Set(
            raw.claimedBattlePassTiers
              .map((n) => Number(n))
              .filter((n) => Number.isInteger(n) && Boolean(BATTLE_PASS_BY_TIER[n]))
          )
        ).sort((a, b) => a - b)
      : [];
  return {
    ...raw,
    displayName: sanitizeDisplayName(String(raw.displayName || raw.username), raw.username),
    color: VALID_COLORS.has(raw.color) ? raw.color : PLAYER_COLORS[0],
    avatar: safeAvatar,
    useCustomAvatar: Boolean(raw.useCustomAvatar && raw.avatarVersion),
    equippedPet:
      raw.equippedPet && VALID_PET_IDS.has(raw.equippedPet) && hasUnlockedPet(unlocked, raw.equippedPet)
        ? raw.equippedPet
        : undefined,
    avatarAnimation:
      raw.avatarAnimation &&
      VALID_ANIMATION_IDS.has(raw.avatarAnimation) &&
      hasUnlockedAnimation(unlocked, raw.avatarAnimation)
        ? raw.avatarAnimation
        : undefined,
    avatarFrame:
      raw.avatarFrame &&
      VALID_FRAME_IDS.has(raw.avatarFrame) &&
      hasUnlockedFrame(unlocked, raw.avatarFrame)
        ? raw.avatarFrame
        : undefined,
    unlockedRewards: unlocked,
    achievements: Array.isArray(raw.achievements) ? raw.achievements : [],
    scratchTickets: Array.isArray(raw.scratchTickets) ? raw.scratchTickets : [],
    bonusStars: Number(raw.bonusStars) || 0,
    xp: Math.max(0, Math.floor(Number(raw.xp) || 0)),
    showLevelInGame: raw.showLevelInGame !== false,
    lastWheelSpinDay:
      typeof raw.lastWheelSpinDay === 'string' && DAY_KEY_RE.test(raw.lastWheelSpinDay)
        ? raw.lastWheelSpinDay
        : undefined,
    wheelStreak: Math.max(0, Math.floor(Number(raw.wheelStreak) || 0)),
    quests: Array.isArray(raw.quests) ? raw.quests : [],
    battlePassSeasonId: BATTLE_PASS_SEASON_ID,
    claimedBattlePassTiers: claimedTiers,
    stats: { ...defaultStats(), ...(raw.stats ?? {}) },
  };
}

function syncQuestsForNow(rec: AccountRecord, now = Date.now()): PlayerQuestState[] {
  const { dayKey, weekKey, daily, weekly } = getActiveQuestDefinitions(now);
  const existing = new Map<string, PlayerQuestState>();
  for (const q of rec.quests) {
    if (q && typeof q.id === 'string') existing.set(q.id, q);
  }
  const buildList = (defs: typeof daily, periodKey: string): PlayerQuestState[] =>
    defs.map((def) => {
      const id = `${def.frequency}:${periodKey}:${def.key}`;
      const prev = existing.get(id);
      const progress = Math.min(def.target, Math.max(0, Math.floor(Number(prev?.progress ?? 0))));
      return {
        id,
        key: def.key,
        periodKey,
        frequency: def.frequency,
        title: def.title,
        description: def.description,
        metric: def.metric,
        target: def.target,
        progress,
        xpReward: def.xpReward,
        ticketReward: def.ticketReward,
        claimed: Boolean(prev?.claimed),
        claimedAt: typeof prev?.claimedAt === 'number' ? prev.claimedAt : undefined,
      };
    });
  const synced = [...buildList(daily, dayKey), ...buildList(weekly, weekKey)];
  rec.quests = synced;
  return synced;
}

function buildAvatarUrl(rec: AccountRecord): string | undefined {
  if (!rec.avatarVersion || !rec.useCustomAvatar) return undefined;
  return `/api/avatar?id=${encodeURIComponent(rec.id)}&v=${rec.avatarVersion}`;
}

export function toPublicAccount(raw: AccountRecord, now = Date.now()): AccountPublic {
  const rec = normalizeRecord(raw);
  const quests = syncQuestsForNow(rec, now);
  const lp = computeLevelProgress(rec.xp);
  const todayKey = getUtcDayKey(now);
  return {
    id: rec.id,
    username: rec.username,
    displayName: rec.displayName,
    color: rec.color,
    avatar: rec.avatar,
    customAvatarUrl: rec.avatarVersion
      ? `/api/avatar?id=${encodeURIComponent(rec.id)}&v=${rec.avatarVersion}`
      : undefined,
    hasCustomAvatar: Boolean(rec.avatarVersion),
    useCustomAvatar: Boolean(rec.useCustomAvatar && rec.avatarVersion),
    equippedPet: rec.equippedPet,
    avatarAnimation: rec.avatarAnimation,
    avatarFrame: rec.avatarFrame,
    unlockedRewards: [...rec.unlockedRewards],
    achievements: [...rec.achievements],
    scratchTickets: rec.scratchTickets.slice(-MAX_STORED_TICKETS),
    bonusStars: rec.bonusStars,
    xp: lp.xp,
    level: lp.level,
    xpIntoLevel: lp.xpIntoLevel,
    xpForNextLevel: lp.xpForNextLevel,
    showLevelInGame: rec.showLevelInGame,
    lastWheelSpinDay: rec.lastWheelSpinDay,
    wheelStreak: rec.wheelStreak,
    canSpinWheelToday: rec.lastWheelSpinDay !== todayKey,
    quests,
    battlePassSeasonId: rec.battlePassSeasonId,
    claimedBattlePassTiers: [...rec.claimedBattlePassTiers],
    stats: { ...rec.stats },
    createdAt: rec.createdAt,
  };
}

function toMiniProfile(raw: AccountRecord): UserMiniProfile {
  const rec = normalizeRecord(raw);
  return {
    id: rec.id,
    username: rec.username,
    displayName: rec.displayName,
    color: rec.color,
    avatar: rec.avatar,
    customAvatarUrl: buildAvatarUrl(rec),
    equippedPet: rec.equippedPet,
    avatarAnimation: rec.avatarAnimation,
    avatarFrame: rec.avatarFrame,
    level: rec.showLevelInGame !== false ? computeLevelProgress(rec.xp).level : undefined,
  };
}

function hashPassword(password: string, saltHex: string): Promise<string> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, saltHex, 64, { N: 16384, r: 8, p: 1 }, (err, derived) => {
      if (err) reject(err);
      else resolve(derived.toString('hex'));
    });
  });
}

async function verifyPassword(password: string, saltHex: string, expectedHex: string): Promise<boolean> {
  try {
    const derived = await hashPassword(password, saltHex);
    const a = Buffer.from(derived, 'hex');
    const b = Buffer.from(expectedHex, 'hex');
    if (a.length !== b.length || a.length === 0) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

async function loadAccountById(userId: string): Promise<AccountRecord | null> {
  if (!USER_ID_RE.test(userId)) return null;
  const raw = await kvHGet(KEY_USERS, userId);
  if (!raw) return null;
  try {
    return normalizeRecord(JSON.parse(raw) as AccountRecord);
  } catch {
    return null;
  }
}

async function saveAccount(rec: AccountRecord): Promise<void> {
  rec.updatedAt = Date.now();
  await kvHSet(KEY_USERS, rec.id, JSON.stringify(rec));
}

function trimTickets(tickets: ScratchTicket[]): ScratchTicket[] {
  if (tickets.length <= MAX_STORED_TICKETS) return tickets;
  const unscratched = tickets.filter((t) => !t.scratched);
  const scratched = tickets.filter((t) => t.scratched).slice(-(MAX_STORED_TICKETS - unscratched.length));
  return [...scratched, ...unscratched].slice(-MAX_STORED_TICKETS);
}

function grantTickets(rec: AccountRecord, count: number, reason: string, now = Date.now()): void {
  const n = Math.max(0, Math.min(20, Math.floor(count)));
  for (let i = 0; i < n; i++) {
    rec.scratchTickets.push({
      id: `t_${generateItemId()}`,
      reason,
      createdAt: now,
      scratched: false,
    });
  }
  if (n > 0) {
    rec.scratchTickets = trimTickets(rec.scratchTickets);
  }
}

function incrementQuests(
  rec: AccountRecord,
  deltas: Partial<Record<QuestMetric, number>>,
  now = Date.now()
): void {
  const quests = syncQuestsForNow(rec, now);
  for (const q of quests) {
    if (q.claimed) continue;
    const raw = deltas[q.metric];
    if (typeof raw === 'number' && raw > 0) {
      q.progress = Math.min(q.target, q.progress + Math.floor(raw));
    }
  }
}

function evaluateAchievements(rec: AccountRecord, now = Date.now()): AchievementId[] {
  const owned = new Set<AchievementId>(rec.achievements);
  const newlyUnlocked: AchievementId[] = [];
  for (const def of ACHIEVEMENT_CATALOG) {
    if (owned.has(def.id)) continue;
    const val = Number(rec.stats[def.statKey] ?? 0);
    if (val >= def.target) {
      owned.add(def.id);
      rec.achievements.push(def.id);
      newlyUnlocked.push(def.id);
      rec.xp += ACHIEVEMENT_XP_REWARD;
      grantTickets(rec, 1, `Auszeichnung: ${def.title}`, now);
    }
  }
  return newlyUnlocked;
}

export async function createSession(userId: string): Promise<string> {
  const token = crypto.randomBytes(32).toString('base64url');
  const hash = hashSessionToken(token);
  await kvSet(keySession(hash), JSON.stringify({ userId, createdAt: Date.now() }), SESSION_TTL_SEC);
  return token;
}

export async function resolveSessionAccount(rawToken: unknown): Promise<AccountRecord | null> {
  if (typeof rawToken !== 'string' || !TOKEN_RE.test(rawToken)) return null;
  const hash = hashSessionToken(rawToken);
  const raw = await kvGet(keySession(hash));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { userId?: string };
    if (!parsed?.userId) return null;
    return await loadAccountById(parsed.userId);
  } catch {
    return null;
  }
}

export async function revokeSessionToken(rawToken: unknown): Promise<void> {
  if (typeof rawToken !== 'string' || !TOKEN_RE.test(rawToken)) return;
  await kvDel(keySession(hashSessionToken(rawToken)));
}

export async function resolveVerifiedAccountProfile(
  rawToken: unknown
): Promise<VerifiedAccountProfile | null> {
  const rec = await resolveSessionAccount(rawToken);
  if (!rec) return null;
  return {
    accountId: rec.id,
    username: rec.username,
    displayName: rec.displayName,
    color: rec.color,
    avatar: rec.avatar,
    customAvatarUrl: buildAvatarUrl(rec),
    equippedPet: rec.equippedPet,
    avatarAnimation: rec.avatarAnimation,
    avatarFrame: rec.avatarFrame,
    level: rec.showLevelInGame !== false ? computeLevelProgress(rec.xp).level : undefined,
    unlockedRewards: [...rec.unlockedRewards],
  };
}

export function isAvatarAllowedForProfile(
  rawAvatar: unknown,
  verified?: VerifiedAccountProfile | null
): AvatarId | undefined {
  if (typeof rawAvatar !== 'string' || !VALID_AVATARS.has(rawAvatar)) return undefined;
  const id = rawAvatar as AvatarId;
  if (BASE_AVATAR_SET.has(id)) return id;
  if (verified && hasUnlockedAvatar(verified.unlockedRewards, id)) return id;
  return undefined;
}

export async function registerAccount(params: {
  username: unknown;
  password: unknown;
  displayName?: unknown;
}): Promise<ServiceResult<{ token: string; account: AccountPublic }>> {
  const username = String(params.username ?? '').trim();
  const password = String(params.password ?? '');

  if (!USERNAME_RE.test(username)) {
    return {
      ok: false,
      status: 400,
      error: 'Benutzername muss 3–20 Zeichen lang sein (Buchstaben, Zahlen, . _ -).',
    };
  }
  if (password.length < 6 || password.length > 128) {
    return {
      ok: false,
      status: 400,
      error: 'Passwort muss zwischen 6 und 128 Zeichen lang sein.',
    };
  }

  const usernameLower = username.toLowerCase();
  const userId = `u_${generateUserId()}`;
  const reserved = await kvHSetNX(KEY_USERNAMES, usernameLower, userId);
  if (!reserved) {
    return {
      ok: false,
      status: 409,
      error: 'Dieser Benutzername ist bereits vergeben.',
    };
  }

  try {
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = await hashPassword(password, salt);
    const now = Date.now();
    const displayName = sanitizeDisplayName(String(params.displayName ?? username), username);
    const rec: AccountRecord = {
      id: userId,
      username,
      usernameLower,
      displayName,
      passwordHash,
      passwordSalt: salt,
      color: PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)],
      avatar: 'fish',
      useCustomAvatar: false,
      unlockedRewards: [],
      achievements: [],
      scratchTickets: [
        {
          id: `t_${generateItemId()}`,
          reason: 'Willkommens-Los',
          createdAt: now,
          scratched: false,
        },
      ],
      bonusStars: 0,
      xp: 0,
      showLevelInGame: true,
      wheelStreak: 0,
      quests: [],
      battlePassSeasonId: BATTLE_PASS_SEASON_ID,
      claimedBattlePassTiers: [],
      stats: defaultStats(),
      createdAt: now,
      updatedAt: now,
    };
    await saveAccount(rec);
    const token = await createSession(userId);
    return { ok: true, status: 201, data: { token, account: toPublicAccount(rec) } };
  } catch (err) {
    await kvHDel(KEY_USERNAMES, usernameLower).catch(() => {});
    throw err;
  }
}

export async function loginAccount(params: {
  username: unknown;
  password: unknown;
}): Promise<ServiceResult<{ token: string; account: AccountPublic }>> {
  const username = String(params.username ?? '').trim();
  const password = String(params.password ?? '');
  if (!username || !password || password.length > 128) {
    return { ok: false, status: 401, error: 'Benutzername oder Passwort falsch.' };
  }
  const userId = await kvHGet(KEY_USERNAMES, username.toLowerCase());
  if (!userId) {
    return { ok: false, status: 401, error: 'Benutzername oder Passwort falsch.' };
  }
  const rec = await loadAccountById(userId);
  if (!rec) {
    return { ok: false, status: 401, error: 'Benutzername oder Passwort falsch.' };
  }
  const valid = await verifyPassword(password, rec.passwordSalt, rec.passwordHash);
  if (!valid) {
    return { ok: false, status: 401, error: 'Benutzername oder Passwort falsch.' };
  }
  const token = await createSession(rec.id);
  return { ok: true, status: 200, data: { token, account: toPublicAccount(rec) } };
}

export async function deleteAccount(
  userId: string,
  passwordRaw: unknown
): Promise<ServiceResult<{ ok: true }>> {
  const password = String(passwordRaw ?? '');
  if (!USER_ID_RE.test(userId) || !password || password.length > 128) {
    return { ok: false, status: 400, error: 'Bitte bestätige dein Passwort.' };
  }
  const rec = await loadAccountById(userId);
  if (!rec) {
    return { ok: false, status: 404, error: 'Konto nicht gefunden.' };
  }
  const valid = await verifyPassword(password, rec.passwordSalt, rec.passwordHash);
  if (!valid) {
    return { ok: false, status: 401, error: 'Passwort ist falsch.' };
  }

  const [friendsMap, inMap, outMap] = await Promise.all([
    kvHGetAll(keyFriends(userId)),
    kvHGetAll(keyFreqIn(userId)),
    kvHGetAll(keyFreqOut(userId)),
  ]);
  const peerCleanups: Promise<void>[] = [];
  for (const friendId of Object.keys(friendsMap)) {
    peerCleanups.push(kvHDel(keyFriends(friendId), userId));
  }
  for (const senderId of Object.keys(inMap)) {
    peerCleanups.push(kvHDel(keyFreqOut(senderId), userId));
  }
  for (const targetId of Object.keys(outMap)) {
    peerCleanups.push(kvHDel(keyFreqIn(targetId), userId));
  }
  await Promise.all([
    ...peerCleanups,
    kvHDel(KEY_USERS, userId),
    kvHDel(KEY_USERNAMES, rec.usernameLower),
    kvDel(keyAvatar(userId)),
    kvDel(keyFriends(userId)),
    kvDel(keyFreqIn(userId)),
    kvDel(keyFreqOut(userId)),
    kvDel(keyInvites(userId)),
    kvDel(keyClaims(userId)),
  ]);
  return { ok: true, status: 200, data: { ok: true } };
}

export async function updateAccountProfile(
  userId: string,
  patch: {
    displayName?: unknown;
    color?: unknown;
    avatar?: unknown;
    useCustomAvatar?: unknown;
    equippedPet?: unknown;
    avatarAnimation?: unknown;
    avatarFrame?: unknown;
    showLevelInGame?: unknown;
  }
): Promise<ServiceResult<{ account: AccountPublic }>> {
  const rec = await loadAccountById(userId);
  if (!rec) return { ok: false, status: 404, error: 'Konto nicht gefunden.' };

  if (typeof patch.displayName === 'string') {
    const clean = sanitizeDisplayName(patch.displayName, '');
    if (clean.length < 2) {
      return { ok: false, status: 400, error: 'Anzeigename muss mindestens 2 Zeichen lang sein.' };
    }
    rec.displayName = clean;
  }

  if (typeof patch.color === 'string') {
    if (!VALID_COLORS.has(patch.color)) {
      return { ok: false, status: 400, error: 'Ungültige Farbe.' };
    }
    rec.color = patch.color;
  }

  if (typeof patch.avatar === 'string') {
    if (!VALID_AVATARS.has(patch.avatar)) {
      return { ok: false, status: 400, error: 'Ungültiges Spieler-Icon.' };
    }
    const nextAvatar = patch.avatar as AvatarId;
    if (!hasUnlockedAvatar(rec.unlockedRewards, nextAvatar)) {
      return { ok: false, status: 403, error: 'Dieses Icon ist noch nicht freigeschaltet.' };
    }
    rec.avatar = nextAvatar;
  }

  if (typeof patch.useCustomAvatar === 'boolean') {
    rec.useCustomAvatar = patch.useCustomAvatar && Boolean(rec.avatarVersion);
  }

  if (patch.equippedPet !== undefined) {
    if (patch.equippedPet === null || patch.equippedPet === '') {
      rec.equippedPet = undefined;
    } else if (
      typeof patch.equippedPet === 'string' &&
      VALID_PET_IDS.has(patch.equippedPet as PetId)
    ) {
      const petId = patch.equippedPet as PetId;
      if (!hasUnlockedPet(rec.unlockedRewards, petId)) {
        return { ok: false, status: 403, error: 'Dieses Haustier ist noch nicht freigeschaltet.' };
      }
      rec.equippedPet = petId;
    } else {
      return { ok: false, status: 400, error: 'Ungültiges Haustier.' };
    }
  }

  if (patch.avatarAnimation !== undefined) {
    if (patch.avatarAnimation === null || patch.avatarAnimation === '') {
      rec.avatarAnimation = undefined;
    } else if (
      typeof patch.avatarAnimation === 'string' &&
      VALID_ANIMATION_IDS.has(patch.avatarAnimation as AvatarAnimationId)
    ) {
      const animId = patch.avatarAnimation as AvatarAnimationId;
      if (!hasUnlockedAnimation(rec.unlockedRewards, animId)) {
        return { ok: false, status: 403, error: 'Diese Animation ist noch nicht freigeschaltet.' };
      }
      rec.avatarAnimation = animId;
    } else {
      return { ok: false, status: 400, error: 'Ungültige Animation.' };
    }
  }

  if (patch.avatarFrame !== undefined) {
    if (patch.avatarFrame === null || patch.avatarFrame === '') {
      rec.avatarFrame = undefined;
    } else if (
      typeof patch.avatarFrame === 'string' &&
      VALID_FRAME_IDS.has(patch.avatarFrame as AvatarFrameId)
    ) {
      const frameId = patch.avatarFrame as AvatarFrameId;
      if (!hasUnlockedFrame(rec.unlockedRewards, frameId)) {
        return { ok: false, status: 403, error: 'Dieser Rahmen ist noch nicht freigeschaltet.' };
      }
      rec.avatarFrame = frameId;
    } else {
      return { ok: false, status: 400, error: 'Ungültiger Rahmen.' };
    }
  }

  if (typeof patch.showLevelInGame === 'boolean') {
    rec.showLevelInGame = patch.showLevelInGame;
  }

  await saveAccount(rec);
  return { ok: true, status: 200, data: { account: toPublicAccount(rec) } };
}

function detectImageMimeFromMagic(buf: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export async function updateAccountAvatar(
  userId: string,
  imageBase64: unknown
): Promise<ServiceResult<{ account: AccountPublic }>> {
  if (typeof imageBase64 !== 'string') {
    return { ok: false, status: 400, error: 'Keine Bilddaten erhalten.' };
  }
  const clean = imageBase64.replace(/\s+/g, '');
  if (!clean || clean.length > Math.ceil((MAX_AVATAR_BYTES * 4) / 3) + 16 || !BASE64_RE.test(clean)) {
    return { ok: false, status: 400, error: 'Ungültiges Bildformat oder Datei zu groß (max. 200 KB).' };
  }
  const buf = Buffer.from(clean, 'base64');
  if (buf.length < 16 || buf.length > MAX_AVATAR_BYTES) {
    return { ok: false, status: 400, error: 'Bildgröße muss unter 200 KB liegen.' };
  }
  const detectedMime = detectImageMimeFromMagic(buf);
  if (!detectedMime) {
    return {
      ok: false,
      status: 400,
      error: 'Nur echte JPG-, PNG- oder WebP-Bilder sind als Profilbild erlaubt.',
    };
  }

  const rec = await loadAccountById(userId);
  if (!rec) return { ok: false, status: 404, error: 'Konto nicht gefunden.' };

  await kvSet(keyAvatar(userId), JSON.stringify({ mime: detectedMime, base64: buf.toString('base64') }));
  rec.avatarVersion = Date.now();
  rec.useCustomAvatar = true;
  await saveAccount(rec);
  return { ok: true, status: 200, data: { account: toPublicAccount(rec) } };
}

export async function removeAccountAvatar(
  userId: string
): Promise<ServiceResult<{ account: AccountPublic }>> {
  const rec = await loadAccountById(userId);
  if (!rec) return { ok: false, status: 404, error: 'Konto nicht gefunden.' };
  await kvDel(keyAvatar(userId));
  rec.avatarVersion = undefined;
  rec.useCustomAvatar = false;
  await saveAccount(rec);
  return { ok: true, status: 200, data: { account: toPublicAccount(rec) } };
}

export async function getAccountAvatarBinary(
  userId: string
): Promise<{ mime: string; buffer: Buffer } | null> {
  if (!USER_ID_RE.test(userId)) return null;
  const raw = await kvGet(keyAvatar(userId));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { mime?: string; base64?: string };
    if (!parsed?.mime || !ALLOWED_AVATAR_MIMES.has(parsed.mime) || typeof parsed.base64 !== 'string') {
      return null;
    }
    const buffer = Buffer.from(parsed.base64, 'base64');
    if (buffer.length < 16 || buffer.length > MAX_AVATAR_BYTES) return null;
    if (!detectImageMimeFromMagic(buffer)) return null;
    return { mime: parsed.mime, buffer };
  } catch {
    return null;
  }
}

// ==================== FRIENDS, INVITES & H2H ====================
function h2hField(idA: string, idB: string): { field: string; firstIsA: boolean } {
  return idA < idB
    ? { field: `${idA}:${idB}`, firstIsA: true }
    : { field: `${idB}:${idA}`, firstIsA: false };
}

async function getH2HFor(myId: string, otherId: string): Promise<H2HRecord> {
  const { field, firstIsA } = h2hField(myId, otherId);
  const raw = await kvHGet(KEY_H2H, field);
  if (!raw) return { wins: 0, losses: 0, matches: 0, updatedAt: 0 };
  try {
    const parsed = JSON.parse(raw) as StoredH2H;
    return {
      wins: firstIsA ? Number(parsed.aWins || 0) : Number(parsed.bWins || 0),
      losses: firstIsA ? Number(parsed.bWins || 0) : Number(parsed.aWins || 0),
      matches: Number(parsed.matches || 0),
      updatedAt: Number(parsed.updatedAt || 0),
    };
  } catch {
    return { wins: 0, losses: 0, matches: 0, updatedAt: 0 };
  }
}

export async function searchAccounts(
  query: string,
  myId: string
): Promise<Array<UserMiniProfile & { relation: 'none' | 'friend' | 'outgoing' | 'incoming' }>> {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const [allUsers, friendsMap, outMap, inMap] = await Promise.all([
    kvHGetAll(KEY_USERS),
    kvHGetAll(keyFriends(myId)),
    kvHGetAll(keyFreqOut(myId)),
    kvHGetAll(keyFreqIn(myId)),
  ]);
  const matches: Array<UserMiniProfile & { relation: 'none' | 'friend' | 'outgoing' | 'incoming' }> = [];
  for (const raw of Object.values(allUsers)) {
    try {
      const rec = normalizeRecord(JSON.parse(raw) as AccountRecord);
      if (rec.id === myId) continue;
      if (
        rec.usernameLower.includes(q) ||
        rec.displayName.toLowerCase().includes(q)
      ) {
        const relation = friendsMap[rec.id]
          ? 'friend'
          : outMap[rec.id]
            ? 'outgoing'
            : inMap[rec.id]
              ? 'incoming'
              : 'none';
        matches.push({ ...toMiniProfile(rec), relation });
        if (matches.length >= 12) break;
      }
    } catch {
      // Skip malformed entry
    }
  }
  return matches.sort((a, b) => {
    const aExact = a.username.toLowerCase().startsWith(q) ? 0 : 1;
    const bExact = b.username.toLowerCase().startsWith(q) ? 0 : 1;
    return aExact - bExact || a.displayName.localeCompare(b.displayName, 'de');
  });
}

export async function getSocialSnapshot(myId: string): Promise<SocialSnapshot> {
  const [friendsMap, inMap, outMap, invitesMap] = await Promise.all([
    kvHGetAll(keyFriends(myId)),
    kvHGetAll(keyFreqIn(myId)),
    kvHGetAll(keyFreqOut(myId)),
    kvHGetAll(keyInvites(myId)),
  ]);

  const now = Date.now();
  const meRec = await loadAccountById(myId);
  const meMini = meRec ? toMiniProfile(meRec) : null;

  const friends: FriendSummary[] = [];
  for (const [friendId, sinceRaw] of Object.entries(friendsMap)) {
    const fRec = await loadAccountById(friendId);
    if (!fRec) continue;
    const h2h = await getH2HFor(myId, friendId);
    friends.push({
      ...toMiniProfile(fRec),
      since: Number(sinceRaw) || 0,
      h2h,
    });
  }
  friends.sort((a, b) => b.h2h.updatedAt - a.h2h.updatedAt || a.displayName.localeCompare(b.displayName, 'de'));

  const incomingRequests: FriendRequestRecord[] = [];
  for (const raw of Object.values(inMap)) {
    try {
      const req = JSON.parse(raw) as StoredFriendRequest;
      const fromRec = await loadAccountById(req.fromUserId);
      if (!fromRec || !meMini) continue;
      incomingRequests.push({
        id: req.id,
        from: toMiniProfile(fromRec),
        to: meMini,
        createdAt: req.createdAt,
      });
    } catch {}
  }
  incomingRequests.sort((a, b) => b.createdAt - a.createdAt);

  const outgoingRequests: FriendRequestRecord[] = [];
  for (const raw of Object.values(outMap)) {
    try {
      const req = JSON.parse(raw) as StoredFriendRequest;
      const toRec = await loadAccountById(req.toUserId);
      if (!toRec || !meMini) continue;
      outgoingRequests.push({
        id: req.id,
        from: meMini,
        to: toMiniProfile(toRec),
        createdAt: req.createdAt,
      });
    } catch {}
  }
  outgoingRequests.sort((a, b) => b.createdAt - a.createdAt);

  const incomingInvites: RoomInviteRecord[] = [];
  for (const [inviteId, raw] of Object.entries(invitesMap)) {
    try {
      const inv = JSON.parse(raw) as StoredInvite;
      if (!inv.expiresAt || inv.expiresAt <= now) {
        await kvHDel(keyInvites(myId), inviteId).catch(() => {});
        continue;
      }
      const fromRec = await loadAccountById(inv.fromUserId);
      if (!fromRec) continue;
      incomingInvites.push({
        id: inv.id,
        roomCode: inv.roomCode,
        kind: inv.kind,
        from: toMiniProfile(fromRec),
        toUserId: inv.toUserId,
        createdAt: inv.createdAt,
        expiresAt: inv.expiresAt,
      });
    } catch {}
  }
  incomingInvites.sort((a, b) => b.createdAt - a.createdAt);

  return { friends, incomingRequests, outgoingRequests, incomingInvites };
}

export async function sendFriendRequest(
  myId: string,
  targetRaw: unknown
): Promise<ServiceResult<{ snapshot: SocialSnapshot; account?: AccountPublic }>> {
  const input = String(targetRaw ?? '').trim();
  if (!input) {
    return { ok: false, status: 400, error: 'Bitte gib einen Benutzernamen an.' };
  }

  let targetId: string | null = null;
  if (USER_ID_RE.test(input) && (await kvHGet(KEY_USERS, input))) {
    targetId = input;
  } else {
    targetId = await kvHGet(KEY_USERNAMES, input.toLowerCase());
  }

  if (!targetId) {
    return { ok: false, status: 404, error: 'Kein Profil mit diesem Namen gefunden.' };
  }
  if (targetId === myId) {
    return { ok: false, status: 400, error: 'Du kannst dir selbst keine Anfrage senden.' };
  }
  if (await kvHGet(keyFriends(myId), targetId)) {
    return { ok: false, status: 409, error: 'Ihr seid bereits befreundet.' };
  }
  if (await kvHGet(keyFreqOut(myId), targetId)) {
    return { ok: false, status: 409, error: 'Anfrage wurde bereits gesendet.' };
  }
  // If the other user already requested us, auto-accept for smooth UX!
  if (await kvHGet(keyFreqIn(myId), targetId)) {
    const accepted = await respondFriendRequest(myId, targetId, true);
    if (!accepted.ok || !accepted.data) {
      return { ok: false, status: accepted.status, error: accepted.error };
    }
    return {
      ok: true,
      status: 200,
      data: { snapshot: accepted.data.snapshot, account: accepted.data.account },
    };
  }

  const req: StoredFriendRequest = {
    id: `fr_${generateItemId()}`,
    fromUserId: myId,
    toUserId: targetId,
    createdAt: Date.now(),
  };
  const payload = JSON.stringify(req);
  await Promise.all([
    kvHSet(keyFreqOut(myId), targetId, payload),
    kvHSet(keyFreqIn(targetId), myId, payload),
  ]);

  return { ok: true, status: 200, data: { snapshot: await getSocialSnapshot(myId) } };
}

export async function respondFriendRequest(
  myId: string,
  fromUserId: unknown,
  accept: boolean
): Promise<ServiceResult<{ snapshot: SocialSnapshot; account?: AccountPublic }>> {
  const senderId = String(fromUserId ?? '').trim();
  if (!USER_ID_RE.test(senderId)) {
    return { ok: false, status: 400, error: 'Ungültige Anfrage.' };
  }
  const existing = await kvHGet(keyFreqIn(myId), senderId);
  if (!existing) {
    return { ok: false, status: 404, error: 'Freundschaftsanfrage nicht mehr vorhanden.' };
  }

  await Promise.all([
    kvHDel(keyFreqIn(myId), senderId),
    kvHDel(keyFreqOut(senderId), myId),
  ]);

  let updatedMe: AccountPublic | undefined;
  if (accept) {
    const now = Date.now();
    await Promise.all([
      kvHSet(keyFriends(myId), senderId, String(now)),
      kvHSet(keyFriends(senderId), myId, String(now)),
    ]);
    const [meRec, senderRec, myFriends, senderFriends] = await Promise.all([
      loadAccountById(myId),
      loadAccountById(senderId),
      kvHGetAll(keyFriends(myId)),
      kvHGetAll(keyFriends(senderId)),
    ]);
    if (meRec) {
      meRec.stats.friendsCount = Object.keys(myFriends).length;
      evaluateAchievements(meRec, now);
      await saveAccount(meRec);
      updatedMe = toPublicAccount(meRec);
    }
    if (senderRec) {
      senderRec.stats.friendsCount = Object.keys(senderFriends).length;
      evaluateAchievements(senderRec, now);
      await saveAccount(senderRec);
    }
  }

  return {
    ok: true,
    status: 200,
    data: { snapshot: await getSocialSnapshot(myId), account: updatedMe },
  };
}

export async function cancelFriendRequest(
  myId: string,
  toUserId: unknown
): Promise<ServiceResult<{ snapshot: SocialSnapshot }>> {
  const targetId = String(toUserId ?? '').trim();
  if (!USER_ID_RE.test(targetId)) {
    return { ok: false, status: 400, error: 'Ungültige Anfrage.' };
  }
  await Promise.all([
    kvHDel(keyFreqOut(myId), targetId),
    kvHDel(keyFreqIn(targetId), myId),
  ]);
  return { ok: true, status: 200, data: { snapshot: await getSocialSnapshot(myId) } };
}

export async function removeFriend(
  myId: string,
  friendId: unknown
): Promise<ServiceResult<{ snapshot: SocialSnapshot }>> {
  const targetId = String(friendId ?? '').trim();
  if (!USER_ID_RE.test(targetId)) {
    return { ok: false, status: 400, error: 'Ungültiger Freund.' };
  }
  await Promise.all([
    kvHDel(keyFriends(myId), targetId),
    kvHDel(keyFriends(targetId), myId),
  ]);
  const [meRec, targetRec, myFriends, targetFriends] = await Promise.all([
    loadAccountById(myId),
    loadAccountById(targetId),
    kvHGetAll(keyFriends(myId)),
    kvHGetAll(keyFriends(targetId)),
  ]);
  if (meRec) {
    meRec.stats.friendsCount = Object.keys(myFriends).length;
    await saveAccount(meRec);
  }
  if (targetRec) {
    targetRec.stats.friendsCount = Object.keys(targetFriends).length;
    await saveAccount(targetRec);
  }
  return { ok: true, status: 200, data: { snapshot: await getSocialSnapshot(myId) } };
}

export async function sendRoomInvite(
  myId: string,
  toUserId: unknown,
  roomCodeRaw: unknown,
  kindRaw: unknown
): Promise<ServiceResult<{ ok: true }>> {
  const targetId = String(toUserId ?? '').trim();
  const roomCode = String(roomCodeRaw ?? '').trim().toUpperCase();
  const kind: RoomInviteKind = kindRaw === 'duel_1v1' ? 'duel_1v1' : 'lobby';

  if (!USER_ID_RE.test(targetId) || !ROOM_CODE_RE.test(roomCode)) {
    return { ok: false, status: 400, error: 'Ungültige Einladung.' };
  }
  if (!(await kvHGet(keyFriends(myId), targetId))) {
    return { ok: false, status: 403, error: 'Du kannst nur Freunde einladen.' };
  }

  const now = Date.now();
  const invite: StoredInvite = {
    id: `inv_${generateItemId()}`,
    roomCode,
    kind,
    fromUserId: myId,
    toUserId: targetId,
    createdAt: now,
    expiresAt: now + INVITE_TTL_MS,
  };
  await kvHSet(keyInvites(targetId), invite.id, JSON.stringify(invite));
  return { ok: true, status: 200, data: { ok: true } };
}

export async function respondRoomInvite(
  myId: string,
  inviteIdRaw: unknown,
  accept: boolean
): Promise<ServiceResult<{ roomCode?: string; snapshot: SocialSnapshot }>> {
  const inviteId = String(inviteIdRaw ?? '').trim();
  if (!USER_ID_RE.test(inviteId)) {
    return { ok: false, status: 400, error: 'Ungültige Einladung.' };
  }
  const raw = await kvHGet(keyInvites(myId), inviteId);
  await kvHDel(keyInvites(myId), inviteId);
  if (!raw) {
    return { ok: false, status: 404, error: 'Einladung ist abgelaufen oder wurde entfernt.' };
  }
  let roomCode: string | undefined;
  try {
    const inv = JSON.parse(raw) as StoredInvite;
    if (accept && inv.expiresAt > Date.now()) {
      roomCode = inv.roomCode;
    } else if (accept) {
      return { ok: false, status: 410, error: 'Diese Einladung ist abgelaufen.' };
    }
  } catch {
    return { ok: false, status: 400, error: 'Ungültige Einladung.' };
  }
  return {
    ok: true,
    status: 200,
    data: { roomCode, snapshot: await getSocialSnapshot(myId) },
  };
}

// ==================== SCRATCH CARDS, WHEEL, QUESTS & BATTLE PASS ====================
export async function scratchTicket(
  myId: string,
  ticketIdRaw: unknown
): Promise<
  ServiceResult<{
    ticket: ScratchTicket;
    reward: RewardDefinition | null;
    bonusStar: boolean;
    account: AccountPublic;
  }>
> {
  const ticketId = String(ticketIdRaw ?? '').trim();
  if (!USER_ID_RE.test(ticketId)) {
    return { ok: false, status: 400, error: 'Ungültiges Rubbellos.' };
  }
  const now = Date.now();
  const claimField = `scratch:${ticketId}`;
  const acquired = await kvHSetNX(keyClaims(myId), claimField, String(now));
  if (!acquired) {
    return { ok: false, status: 409, error: 'Dieses Rubbellos wurde bereits aufgerubbelt.' };
  }

  try {
    const rec = await loadAccountById(myId);
    if (!rec) {
      await kvHDel(keyClaims(myId), claimField).catch(() => {});
      return { ok: false, status: 404, error: 'Konto nicht gefunden.' };
    }

    const ticket = rec.scratchTickets.find((t) => t.id === ticketId);
    if (!ticket) {
      await kvHDel(keyClaims(myId), claimField).catch(() => {});
      return { ok: false, status: 404, error: 'Rubbellos nicht gefunden.' };
    }
    if (ticket.scratched) {
      return { ok: false, status: 409, error: 'Dieses Rubbellos wurde bereits aufgerubbelt.' };
    }

    const reward = pickWeightedReward(rec.unlockedRewards, {
      pool: 'scratch',
      randomFn: cryptoRandomUnit,
    });
    ticket.scratched = true;
    ticket.scratchedAt = now;
    if (reward) {
      rec.unlockedRewards.push(reward.id);
      ticket.rewardId = reward.id;
    } else {
      rec.bonusStars += 1;
      ticket.bonusStar = true;
    }

    rec.stats.ticketsScratched += 1;
    incrementQuests(rec, { tickets_scratched: 1 }, now);
    evaluateAchievements(rec, now);

    await saveAccount(rec);
    return {
      ok: true,
      status: 200,
      data: {
        ticket: { ...ticket },
        reward,
        bonusStar: !reward,
        account: toPublicAccount(rec, now),
      },
    };
  } catch (err) {
    await kvHDel(keyClaims(myId), claimField).catch(() => {});
    throw err;
  }
}

export async function spinDailyWheel(myId: string): Promise<ServiceResult<WheelSpinResult>> {
  const now = Date.now();
  const todayKey = getUtcDayKey(now);
  const claimField = `wheel:${todayKey}`;
  const acquired = await kvHSetNX(keyClaims(myId), claimField, String(now));
  if (!acquired) {
    return { ok: false, status: 409, error: 'Du hast heute bereits am Glücksrad gedreht.' };
  }

  try {
    const rec = await loadAccountById(myId);
    if (!rec) {
      await kvHDel(keyClaims(myId), claimField).catch(() => {});
      return { ok: false, status: 404, error: 'Konto nicht gefunden.' };
    }
    if (rec.lastWheelSpinDay === todayKey) {
      return { ok: false, status: 409, error: 'Du hast heute bereits am Glücksrad gedreht.' };
    }

    const yesterdayKey = getPreviousUtcDayKey(now);
    const wheelStreak = rec.lastWheelSpinDay === yesterdayKey ? rec.wheelStreak + 1 : 1;
    rec.lastWheelSpinDay = todayKey;
    rec.wheelStreak = wheelStreak;
    rec.stats.wheelSpins += 1;

    const { index: wedgeIndex, wedge } = pickWheelWedge(cryptoRandomUnit);
    let xpGained = wedge.xp ?? 0;
    let ticketsGained = wedge.tickets ?? 0;
    let bonusStarsGained = wedge.bonusStars ?? 0;
    let reward: RewardDefinition | null = null;

    if (wedge.kind === 'special') {
      reward =
        pickWeightedReward(rec.unlockedRewards, { pool: 'wheel', randomFn: cryptoRandomUnit }) ??
        pickWeightedReward(rec.unlockedRewards, { pool: 'any', randomFn: cryptoRandomUnit });
      if (reward) {
        rec.unlockedRewards.push(reward.id);
      } else {
        ticketsGained += 2;
        xpGained += 300;
        bonusStarsGained += 2;
      }
    }

    if (xpGained > 0) rec.xp += xpGained;
    if (ticketsGained > 0) {
      grantTickets(rec, ticketsGained, `Glücksrad: ${wedge.label}`, now);
    }
    if (bonusStarsGained > 0) rec.bonusStars += bonusStarsGained;

    let streakBonusTicket = false;
    if (wheelStreak > 0 && wheelStreak % WHEEL_STREAK_BONUS_INTERVAL === 0) {
      streakBonusTicket = true;
      ticketsGained += 1;
      grantTickets(rec, 1, `Glücksrad-Serie: ${wheelStreak} Tage`, now);
    }

    incrementQuests(rec, { wheel_spins: 1 }, now);
    evaluateAchievements(rec, now);
    await saveAccount(rec);

    return {
      ok: true,
      status: 200,
      data: {
        wedgeIndex,
        wedge,
        reward,
        xpGained,
        ticketsGained,
        bonusStarsGained,
        streakBonusTicket,
        wheelStreak,
        account: toPublicAccount(rec, now),
      },
    };
  } catch (err) {
    await kvHDel(keyClaims(myId), claimField).catch(() => {});
    throw err;
  }
}

export async function claimQuest(
  myId: string,
  questIdRaw: unknown
): Promise<
  ServiceResult<{
    quest: PlayerQuestState;
    xpGained: number;
    ticketsGained: number;
    account: AccountPublic;
  }>
> {
  const questId = String(questIdRaw ?? '').trim();
  if (!QUEST_ID_RE.test(questId)) {
    return { ok: false, status: 400, error: 'Ungültige Quest-ID.' };
  }
  const now = Date.now();
  const claimField = `quest:${questId}`;
  const acquired = await kvHSetNX(keyClaims(myId), claimField, String(now));
  if (!acquired) {
    return { ok: false, status: 409, error: 'Diese Quest-Belohnung wurde bereits abgeholt.' };
  }

  try {
    const rec = await loadAccountById(myId);
    if (!rec) {
      await kvHDel(keyClaims(myId), claimField).catch(() => {});
      return { ok: false, status: 404, error: 'Konto nicht gefunden.' };
    }
    const quests = syncQuestsForNow(rec, now);
    const quest = quests.find((q) => q.id === questId);
    if (!quest) {
      await kvHDel(keyClaims(myId), claimField).catch(() => {});
      return { ok: false, status: 404, error: 'Quest nicht gefunden oder abgelaufen.' };
    }
    if (quest.claimed) {
      return { ok: false, status: 409, error: 'Diese Quest-Belohnung wurde bereits abgeholt.' };
    }
    if (quest.progress < quest.target) {
      await kvHDel(keyClaims(myId), claimField).catch(() => {});
      return { ok: false, status: 400, error: 'Diese Quest ist noch nicht abgeschlossen.' };
    }

    quest.claimed = true;
    quest.claimedAt = now;
    const xpGained = quest.xpReward;
    const ticketsGained = quest.ticketReward;
    rec.xp += xpGained;
    if (ticketsGained > 0) {
      grantTickets(rec, ticketsGained, `Quest: ${quest.title}`, now);
    }
    rec.stats.questsCompleted += 1;
    evaluateAchievements(rec, now);
    await saveAccount(rec);

    return {
      ok: true,
      status: 200,
      data: {
        quest: { ...quest },
        xpGained,
        ticketsGained,
        account: toPublicAccount(rec, now),
      },
    };
  } catch (err) {
    await kvHDel(keyClaims(myId), claimField).catch(() => {});
    throw err;
  }
}

export async function claimBattlePassTier(
  myId: string,
  tierRaw: unknown
): Promise<
  ServiceResult<{
    tier: number;
    reward: RewardDefinition | null;
    ticketsGained: number;
    bonusStarsGained: number;
    account: AccountPublic;
  }>
> {
  const tier = Number(tierRaw);
  const def = Number.isInteger(tier) ? BATTLE_PASS_BY_TIER[tier] : undefined;
  if (!def) {
    return { ok: false, status: 400, error: 'Ungültige Battle-Pass-Stufe.' };
  }
  const now = Date.now();
  const claimField = `bp:${BATTLE_PASS_SEASON_ID}:${tier}`;
  const acquired = await kvHSetNX(keyClaims(myId), claimField, String(now));
  if (!acquired) {
    return { ok: false, status: 409, error: 'Diese Stufe wurde bereits abgeholt.' };
  }

  try {
    const rec = await loadAccountById(myId);
    if (!rec) {
      await kvHDel(keyClaims(myId), claimField).catch(() => {});
      return { ok: false, status: 404, error: 'Konto nicht gefunden.' };
    }
    if (rec.claimedBattlePassTiers.includes(tier)) {
      return { ok: false, status: 409, error: 'Diese Stufe wurde bereits abgeholt.' };
    }
    const { level } = computeLevelProgress(rec.xp);
    if (level < tier) {
      await kvHDel(keyClaims(myId), claimField).catch(() => {});
      return { ok: false, status: 403, error: `Ab Level ${tier} freigeschaltet.` };
    }

    rec.claimedBattlePassTiers.push(tier);
    rec.claimedBattlePassTiers.sort((a, b) => a - b);

    let reward: RewardDefinition | null = null;
    let ticketsGained = def.tickets ?? 0;
    let bonusStarsGained = 0;

    if (def.rewardId) {
      const rDef = REWARD_BY_ID[def.rewardId] ?? null;
      if (rDef && !rec.unlockedRewards.includes(rDef.id)) {
        rec.unlockedRewards.push(rDef.id);
        reward = rDef;
      } else if (rDef) {
        ticketsGained += 1;
        bonusStarsGained += 2;
      }
    }

    if (ticketsGained > 0) {
      grantTickets(rec, ticketsGained, `Battle Pass · Lv. ${tier}`, now);
    }
    if (bonusStarsGained > 0) {
      rec.bonusStars += bonusStarsGained;
    }

    await saveAccount(rec);
    return {
      ok: true,
      status: 200,
      data: {
        tier,
        reward,
        ticketsGained,
        bonusStarsGained,
        account: toPublicAccount(rec, now),
      },
    };
  } catch (err) {
    await kvHDel(keyClaims(myId), claimField).catch(() => {});
    throw err;
  }
}

export interface MatchParticipantOutcome {
  accountId?: string;
  team?: TeamId;
  isWinner: boolean;
  eliminated: boolean;
  score: number;
  depthMeters: number;
  correctWordsTotal: number;
  krillionCount: number;
  bestStreak: number;
  jokersUsedCount: number;
  closestSaveMs?: number;
}

export async function recordAccountMatchOutcome(params: {
  teamMode: boolean;
  winningTeam?: TeamId;
  participants: MatchParticipantOutcome[];
}): Promise<void> {
  try {
    const signedIn = params.participants.filter(
      (p): p is MatchParticipantOutcome & { accountId: string } =>
        Boolean(p.accountId && USER_ID_RE.test(p.accountId))
    );
    if (signedIn.length === 0) return;
    const now = Date.now();

    // 1. Update personal stats + XP + milestone tickets + quests + achievements
    for (const p of signedIn) {
      const rec = await loadAccountById(p.accountId);
      if (!rec) continue;
      const words = Math.max(0, Math.floor(p.correctWordsTotal));
      const krillion = Math.max(0, Math.floor(p.krillionCount));
      const streak = Math.max(0, Math.floor(p.bestStreak));
      const depth = Math.max(0, Math.floor(p.depthMeters));
      const jokers = Math.max(0, Math.floor(p.jokersUsedCount));

      rec.stats.gamesPlayed += 1;
      if (p.isWinner) rec.stats.gamesWon += 1;
      rec.stats.correctWords += words;
      rec.stats.krillionHits += krillion;
      rec.stats.bestStreak = Math.max(rec.stats.bestStreak, streak);
      rec.stats.bestDepthMeters = Math.max(rec.stats.bestDepthMeters, depth);
      rec.stats.jokersUsed += jokers;
      if (params.teamMode && p.isWinner) {
        rec.stats.teamWins += 1;
      }
      if (typeof p.closestSaveMs === 'number' && p.closestSaveMs <= 1500) {
        rec.stats.clutchSaves += 1;
      }

      const matchXp =
        25 +
        (p.isWinner ? 50 : 0) +
        Math.min(60, words * 4) +
        Math.min(60, krillion * 20) +
        (params.teamMode ? 15 : 0);
      rec.xp += matchXp;

      if (rec.stats.gamesPlayed % 5 === 0) {
        grantTickets(rec, 1, `Meilenstein: ${rec.stats.gamesPlayed} Partien`, now);
      }
      if (p.isWinner && rec.stats.gamesWon % 3 === 0) {
        grantTickets(rec, 1, `Sieges-Meilenstein: ${rec.stats.gamesWon} Siege`, now);
      }

      incrementQuests(
        rec,
        {
          games_played: 1,
          games_won: p.isWinner ? 1 : 0,
          correct_words: words,
          krillion_hits: krillion,
          jokers_used: jokers,
          team_wins: params.teamMode && p.isWinner ? 1 : 0,
          depth_5k: depth >= 5000 ? 1 : 0,
        },
        now
      );
      evaluateAchievements(rec, now);
      await saveAccount(rec);
    }

    // 2. Update head-to-head stats for opposing pairs of distinct signed-in accounts
    const seenPairs = new Set<string>();
    for (let i = 0; i < signedIn.length; i++) {
      for (let j = i + 1; j < signedIn.length; j++) {
        const a = signedIn[i];
        const b = signedIn[j];
        if (a.accountId === b.accountId) continue;
        const { field, firstIsA } = h2hField(a.accountId, b.accountId);
        if (seenPairs.has(field)) continue;
        seenPairs.add(field);

        let aWon: boolean | null = null;
        if (params.teamMode) {
          if (!a.team || !b.team || a.team === b.team || !params.winningTeam) continue;
          aWon = a.team === params.winningTeam;
        } else {
          if (a.isWinner !== b.isWinner) aWon = a.isWinner;
          else if (a.eliminated !== b.eliminated) aWon = !a.eliminated;
          else if (a.score !== b.score) aWon = a.score > b.score;
          else continue;
        }

        const raw = await kvHGet(KEY_H2H, field);
        let entry: StoredH2H = { aWins: 0, bWins: 0, matches: 0, updatedAt: now };
        if (raw) {
          try {
            const parsed = JSON.parse(raw) as StoredH2H;
            entry = {
              aWins: Number(parsed.aWins || 0),
              bWins: Number(parsed.bWins || 0),
              matches: Number(parsed.matches || 0),
              updatedAt: now,
            };
          } catch {}
        }
        const firstWon = firstIsA ? aWon : !aWon;
        if (firstWon) entry.aWins += 1;
        else entry.bWins += 1;
        entry.matches += 1;
        entry.updatedAt = now;
        await kvHSet(KEY_H2H, field, JSON.stringify(entry));
      }
    }
  } catch {
    // Account stat updates must never break match completion
  }
}

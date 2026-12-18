import crypto from 'crypto';
import { promisify } from 'util';
import {
  ACHIEVEMENT_CATALOG,
  ACHIEVEMENT_PEARL_REWARD,
  ACHIEVEMENT_XP_REWARD,
  BATTLE_PASS_BY_TIER,
  BATTLE_PASS_SEASON_ID,
  CHEST_CATALOG,
  DEFAULT_ADMIN_USERNAMES,
  DEFAULT_LOBBY_AVATAR,
  LOBBY_BASE_AVATAR_SET,
  MILESTONE_ACHIEVEMENT_IDS,
  REWARD_BY_ID,
  REWARD_CATALOG,
  SCRATCH_TICKET_PEARL_COST,
  UNLOCKABLE_AVATAR_SET,
  VALID_ANIMATION_IDS,
  VALID_BANNER_IDS,
  VALID_FRAME_IDS,
  VALID_PET_IDS,
  VALID_TITLE_IDS,
  WHEEL_EXCLUSIVE_REWARDS,
  WHEEL_STREAK_BONUS_INTERVAL,
  computeLevelProgress,
  getActiveQuestDefinitions,
  getPreviousUtcDayKey,
  getUtcDayKey,
  hasUnlockedAnimation,
  hasUnlockedAvatar,
  hasUnlockedBanner,
  hasUnlockedFrame,
  hasUnlockedPet,
  hasUnlockedTitle,
  pickWeightedReward,
  pickWheelWedge,
  safeCustomAvatarUrl,
} from '../src/shared/progression.ts';
import {
  PLAYER_COLORS,
  type AccountPublic,
  type AccountStats,
  type AchievementId,
  type AdminAccountRow,
  type AdminOverviewPayload,
  type AvatarAnimationId,
  type AvatarFrameId,
  type AvatarId,
  type BlockedWordEntry,
  type ChestOpenResult,
  type ChestTierId,
  type FriendRequestRecord,
  type FriendSummary,
  type H2HRecord,
  type PetId,
  type PlayerQuestState,
  type PlayerTitleId,
  type ProfileBannerId,
  type QuestMetric,
  type RewardDefinition,
  type RoomInviteKind,
  type RoomInviteRecord,
  type ScratchTicket,
  type ShellGameResult,
  type ShellOutcome,
  type SocialSnapshot,
  type TeamId,
  type UserMiniProfile,
  type WheelSpinResult,
} from '../src/shared/types.ts';
import {
  BLOCKED_WORDS_HASH_KEY,
  invalidateBlockedWordsCache,
  normalizeBlockedWordKey,
} from './promptBank.ts';
import {
  clearPlayerBestWordAsync,
  deleteMatchHistoryAsync,
  deletePlayerStatsAsync,
  getLeaderboardAsync,
  getRecentMatchesAsync,
  getStorageModeLabel,
  kvDel,
  kvGet,
  kvHDel,
  kvHGet,
  kvHGetAll,
  kvHSet,
  kvHSetNX,
  kvSet,
} from './storage.ts';

const scryptAsync = promisify(crypto.scrypt);

const USERS_HASH = 'kt:users';
const USERNAMES_HASH = 'kt:usernames';
const AVATARS_HASH = 'kt:avatars';
const SESSION_PREFIX = 'kt:session:';
const SESSION_TTL_SEC = 60 * 60 * 24 * 30;
const INVITE_TTL_MS = 5 * 60 * 1000;
const MAX_AVATAR_BYTES = 256 * 1024;
const MAX_SCRATCH_TICKETS = 60;

interface StoredQuestProgress {
  progress: number;
  claimed: boolean;
  claimedAt?: number;
}

interface StoredAccount {
  id: string;
  username: string;
  usernameLower: string;
  displayName: string;
  passwordSalt: string;
  passwordHash: string;
  color: string;
  avatar: AvatarId;
  customAvatarId?: string;
  customAvatarVersion?: string;
  useCustomAvatar: boolean;
  equippedPet?: PetId;
  avatarAnimation?: AvatarAnimationId;
  avatarFrame?: AvatarFrameId;
  equippedTitle?: PlayerTitleId;
  equippedBanner?: ProfileBannerId;
  unlockedRewards: string[];
  achievements: AchievementId[];
  scratchTickets: ScratchTicket[];
  bonusStars: number;
  pearls: number;
  xp: number;
  showLevelInGame: boolean;
  lastWheelSpinDay?: string;
  wheelStreak: number;
  lastShellGameDay?: string;
  questProgress: Record<string, StoredQuestProgress>;
  battlePassSeasonId: string;
  claimedBattlePassTiers: number[];
  stats: AccountStats;
  isAdmin?: boolean;
  banned?: boolean;
  createdAt: number;
}

interface StoredFriendRequest {
  id: string;
  fromUserId: string;
  toUserId: string;
  createdAt: number;
}

interface StoredRoomInvite {
  id: string;
  roomCode: string;
  kind: RoomInviteKind;
  fromUserId: string;
  toUserId: string;
  createdAt: number;
  expiresAt: number;
}

interface StoredAvatar {
  mime: string;
  dataBase64: string;
  ownerId: string;
  updatedAt: number;
}

export interface VerifiedAccountProfile {
  accountId: string;
  displayName: string;
  avatar: AvatarId;
  color: string;
  customAvatarUrl?: string;
  equippedPet?: PetId;
  avatarAnimation?: AvatarAnimationId;
  avatarFrame?: AvatarFrameId;
  equippedTitle?: PlayerTitleId;
  level?: number;
  unlockedRewards: string[];
}

export interface ServiceResult<T = unknown> {
  ok: boolean;
  status?: number;
  error?: string;
  data?: T;
}

function getEnvAdminSet(): Set<string> {
  const set = new Set<string>(DEFAULT_ADMIN_USERNAMES.map((u) => u.toLowerCase()));
  const raw = (process.env.ADMIN_USERNAMES || '').trim();
  if (raw) {
    for (const part of raw.split(',')) {
      const clean = part.trim().toLowerCase();
      if (clean) set.add(clean);
    }
  }
  return set;
}

function isPrimaryAdminUsername(usernameLower: string): boolean {
  return getEnvAdminSet().has(usernameLower.toLowerCase());
}

function isAccountAdmin(acc: StoredAccount): boolean {
  if (isPrimaryAdminUsername(acc.usernameLower)) return true;
  return Boolean(acc.isAdmin);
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

function randomId(bytes = 12): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

function secureRandomUnit(): number {
  return crypto.randomInt(0, 1_000_000_000) / 1_000_000_000;
}

async function hashPassword(password: string): Promise<{ salt: string; hash: string }> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return { salt, hash: derived.toString('hex') };
}

async function verifyPassword(password: string, salt: string, expectedHex: string): Promise<boolean> {
  try {
    const derived = (await scryptAsync(password, salt, 64)) as Buffer;
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function sanitizeDisplayName(raw: unknown, fallback: string): string {
  const clean = String(raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 22);
  return clean.length >= 2 ? clean : fallback;
}

function validateUsername(raw: unknown): { ok: true; username: string; lower: string } | { ok: false; error: string } {
  const username = String(raw ?? '').trim();
  if (username.length < 3 || username.length > 20) {
    return { ok: false, error: 'Benutzername muss 3–20 Zeichen lang sein.' };
  }
  if (!/^[A-Za-z0-9_.-]+$/.test(username)) {
    return { ok: false, error: 'Benutzername darf nur Buchstaben, Zahlen, _, . und - enthalten.' };
  }
  return { ok: true, username, lower: username.toLowerCase() };
}

function validatePassword(raw: unknown): { ok: true; password: string } | { ok: false; error: string } {
  const password = String(raw ?? '');
  if (password.length < 6 || password.length > 128) {
    return { ok: false, error: 'Passwort muss mindestens 6 Zeichen lang sein.' };
  }
  return { ok: true, password };
}

function normalizeColor(raw: unknown, fallback: string = PLAYER_COLORS[0]): string {
  const s = String(raw ?? '').trim();
  if ((PLAYER_COLORS as readonly string[]).includes(s)) return s;
  return fallback;
}

function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function createSession(userId: string): Promise<string> {
  const token = crypto.randomBytes(32).toString('base64url');
  const key = `${SESSION_PREFIX}${hashSessionToken(token)}`;
  await kvSet(key, JSON.stringify({ userId, createdAt: Date.now() }), SESSION_TTL_SEC);
  return token;
}

export async function revokeSession(token: string | undefined): Promise<void> {
  if (!token) return;
  await kvDel(`${SESSION_PREFIX}${hashSessionToken(token)}`);
}

async function loadAccountById(userId: string): Promise<StoredAccount | null> {
  const raw = await kvHGet(USERS_HASH, userId);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StoredAccount;
    if (!parsed || typeof parsed.id !== 'string') return null;
    parsed.stats = { ...defaultStats(), ...(parsed.stats ?? {}) };
    parsed.unlockedRewards = Array.isArray(parsed.unlockedRewards) ? parsed.unlockedRewards : [];
    parsed.achievements = Array.isArray(parsed.achievements) ? parsed.achievements : [];
    parsed.scratchTickets = Array.isArray(parsed.scratchTickets) ? parsed.scratchTickets : [];
    parsed.questProgress = parsed.questProgress && typeof parsed.questProgress === 'object' ? parsed.questProgress : {};
    parsed.claimedBattlePassTiers = Array.isArray(parsed.claimedBattlePassTiers) ? parsed.claimedBattlePassTiers : [];
    if (parsed.battlePassSeasonId !== BATTLE_PASS_SEASON_ID) {
      parsed.battlePassSeasonId = BATTLE_PASS_SEASON_ID;
      parsed.claimedBattlePassTiers = [];
    }
    if (typeof parsed.showLevelInGame !== 'boolean') parsed.showLevelInGame = true;
    if (!Number.isFinite(parsed.xp) || parsed.xp < 0) parsed.xp = 0;
    if (!Number.isFinite(parsed.bonusStars) || parsed.bonusStars < 0) parsed.bonusStars = 0;
    if (!Number.isFinite(parsed.pearls) || parsed.pearls < 0) parsed.pearls = 0;
    if (!Number.isFinite(parsed.wheelStreak) || parsed.wheelStreak < 0) parsed.wheelStreak = 0;
    if (
      !LOBBY_BASE_AVATAR_SET.has(parsed.avatar) &&
      !(UNLOCKABLE_AVATAR_SET.has(parsed.avatar) && hasUnlockedAvatar(parsed.unlockedRewards, parsed.avatar))
    ) {
      parsed.avatar = DEFAULT_LOBBY_AVATAR;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function saveAccount(acc: StoredAccount): Promise<void> {
  await kvHSet(USERS_HASH, acc.id, JSON.stringify(acc));
}

async function resolveSessionUserId(token: string | undefined): Promise<string | null> {
  if (!token || !/^[A-Za-z0-9_-]{16,128}$/.test(token)) return null;
  const raw = await kvGet(`${SESSION_PREFIX}${hashSessionToken(token)}`);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { userId?: string };
    return typeof parsed.userId === 'string' ? parsed.userId : null;
  } catch {
    return null;
  }
}

async function resolveSessionAccount(token: string | undefined): Promise<StoredAccount | null> {
  const userId = await resolveSessionUserId(token);
  if (!userId) return null;
  const acc = await loadAccountById(userId);
  if (!acc || acc.banned) return null;
  return acc;
}

function getCustomAvatarUrl(acc: StoredAccount): string | undefined {
  if (!acc.customAvatarId) return undefined;
  const v = acc.customAvatarVersion ? `&v=${acc.customAvatarVersion}` : '';
  return safeCustomAvatarUrl(`/api/avatar?id=${acc.customAvatarId}${v}`);
}

function buildActiveQuests(acc: StoredAccount, nowMs = Date.now()): PlayerQuestState[] {
  const { dayKey, weekKey, daily, weekly } = getActiveQuestDefinitions(nowMs);
  const toState = (def: (typeof daily)[number], periodKey: string): PlayerQuestState => {
    const id = `${periodKey}:${def.key}`;
    const saved = acc.questProgress[id];
    const progress = Math.min(def.target, Math.max(0, Math.floor(saved?.progress ?? 0)));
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
      claimed: Boolean(saved?.claimed),
      claimedAt: saved?.claimedAt,
    };
  };
  return [
    ...daily.map((d) => toState(d, dayKey)),
    ...weekly.map((w) => toState(w, weekKey)),
  ];
}

function pruneOldQuestProgress(acc: StoredAccount, nowMs = Date.now()): void {
  const { dayKey, weekKey } = getActiveQuestDefinitions(nowMs);
  const next: Record<string, StoredQuestProgress> = {};
  for (const [id, val] of Object.entries(acc.questProgress)) {
    if (id.startsWith(`${dayKey}:`) || id.startsWith(`${weekKey}:`)) {
      next[id] = val;
    }
  }
  acc.questProgress = next;
}

function incrementQuestMetric(acc: StoredAccount, metric: QuestMetric, delta: number, nowMs = Date.now()): void {
  if (delta <= 0) return;
  const { dayKey, weekKey, daily, weekly } = getActiveQuestDefinitions(nowMs);
  const apply = (defs: typeof daily, periodKey: string) => {
    for (const def of defs) {
      if (def.metric !== metric) continue;
      const id = `${periodKey}:${def.key}`;
      const cur = acc.questProgress[id] ?? { progress: 0, claimed: false };
      cur.progress = Math.min(def.target, cur.progress + delta);
      acc.questProgress[id] = cur;
    }
  };
  apply(daily, dayKey);
  apply(weekly, weekKey);
}

function grantScratchTickets(acc: StoredAccount, count: number, reason: string, nowMs = Date.now()): number {
  const safeCount = Math.max(0, Math.min(20, Math.floor(count)));
  let added = 0;
  for (let i = 0; i < safeCount; i++) {
    if (acc.scratchTickets.length >= MAX_SCRATCH_TICKETS) {
      const oldestScratchedIdx = acc.scratchTickets.findIndex((t) => t.scratched);
      if (oldestScratchedIdx >= 0) {
        acc.scratchTickets.splice(oldestScratchedIdx, 1);
      } else {
        break;
      }
    }
    acc.scratchTickets.unshift({
      id: randomId(9),
      reason,
      createdAt: nowMs,
      scratched: false,
    });
    added += 1;
  }
  return added;
}

function evaluateAchievements(acc: StoredAccount, nowMs = Date.now()): AchievementId[] {
  const owned = new Set<AchievementId>(acc.achievements);
  const newlyUnlocked: AchievementId[] = [];
  for (const def of ACHIEVEMENT_CATALOG) {
    if (owned.has(def.id)) continue;
    const val = Number(acc.stats[def.statKey] ?? 0);
    if (val >= def.target) {
      owned.add(def.id);
      acc.achievements.push(def.id);
      acc.xp += ACHIEVEMENT_XP_REWARD;
      acc.pearls += ACHIEVEMENT_PEARL_REWARD;
      if (MILESTONE_ACHIEVEMENT_IDS.has(def.id)) {
        grantScratchTickets(acc, 1, `Auszeichnung: ${def.title}`, nowMs);
      }
      newlyUnlocked.push(def.id);
    }
  }
  return newlyUnlocked;
}

function toPublicAccount(acc: StoredAccount, nowMs = Date.now()): AccountPublic {
  const { level, xpIntoLevel, xpForNextLevel } = computeLevelProgress(acc.xp);
  const today = getUtcDayKey(nowMs);
  const customUrl = getCustomAvatarUrl(acc);
  const admin = isAccountAdmin(acc);
  return {
    id: acc.id,
    username: acc.username,
    displayName: acc.displayName,
    color: acc.color,
    avatar: acc.avatar,
    customAvatarUrl: customUrl,
    hasCustomAvatar: Boolean(customUrl),
    useCustomAvatar: Boolean(acc.useCustomAvatar && customUrl),
    equippedPet: acc.equippedPet,
    avatarAnimation: acc.avatarAnimation,
    avatarFrame: acc.avatarFrame,
    equippedTitle: acc.equippedTitle,
    equippedBanner: acc.equippedBanner,
    unlockedRewards: [...acc.unlockedRewards],
    achievements: [...acc.achievements],
    scratchTickets: [...acc.scratchTickets],
    bonusStars: acc.bonusStars,
    pearls: acc.pearls,
    xp: acc.xp,
    level,
    xpIntoLevel,
    xpForNextLevel,
    showLevelInGame: acc.showLevelInGame,
    lastWheelSpinDay: acc.lastWheelSpinDay,
    wheelStreak: acc.wheelStreak,
    canSpinWheelToday: acc.lastWheelSpinDay !== today,
    lastShellGameDay: acc.lastShellGameDay,
    canPlayShellGameToday: acc.lastShellGameDay !== today,
    quests: buildActiveQuests(acc, nowMs),
    battlePassSeasonId: acc.battlePassSeasonId,
    claimedBattlePassTiers: [...acc.claimedBattlePassTiers],
    stats: { ...acc.stats },
    isAdmin: admin,
    banned: Boolean(acc.banned),
    createdAt: acc.createdAt,
  };
}

function toMiniProfile(acc: StoredAccount): UserMiniProfile {
  const { level } = computeLevelProgress(acc.xp);
  const customUrl = acc.useCustomAvatar ? getCustomAvatarUrl(acc) : undefined;
  return {
    id: acc.id,
    username: acc.username,
    displayName: acc.displayName,
    color: acc.color,
    avatar: acc.avatar,
    customAvatarUrl: customUrl,
    equippedPet: acc.equippedPet,
    avatarAnimation: acc.avatarAnimation,
    avatarFrame: acc.avatarFrame,
    equippedTitle: acc.equippedTitle,
    equippedBanner: acc.equippedBanner,
    level: acc.showLevelInGame ? level : undefined,
  };
}

export function isAvatarAllowedForProfile(
  raw: unknown,
  verified?: VerifiedAccountProfile | null
): AvatarId | undefined {
  if (typeof raw !== 'string') return undefined;
  const candidate = raw.trim() as AvatarId;
  if (LOBBY_BASE_AVATAR_SET.has(candidate)) return candidate;
  if (UNLOCKABLE_AVATAR_SET.has(candidate)) {
    if (verified && hasUnlockedAvatar(verified.unlockedRewards, candidate)) {
      return candidate;
    }
    return undefined;
  }
  return undefined;
}

export async function resolveVerifiedAccountProfile(
  authToken: unknown
): Promise<VerifiedAccountProfile | null> {
  const tokenStr = typeof authToken === 'string' ? authToken : undefined;
  const acc = await resolveSessionAccount(tokenStr);
  if (!acc) return null;
  const { level } = computeLevelProgress(acc.xp);
  const customUrl = acc.useCustomAvatar ? getCustomAvatarUrl(acc) : undefined;
  return {
    accountId: acc.id,
    displayName: acc.displayName,
    avatar: acc.avatar,
    color: acc.color,
    customAvatarUrl: customUrl,
    equippedPet: acc.equippedPet,
    avatarAnimation: acc.avatarAnimation,
    avatarFrame: acc.avatarFrame,
    equippedTitle: acc.equippedTitle,
    level: acc.showLevelInGame ? level : undefined,
    unlockedRewards: [...acc.unlockedRewards],
  };
}

// === Auth & Profile ===

export async function registerAccount(params: {
  username: unknown;
  password: unknown;
  displayName?: unknown;
  color?: unknown;
}): Promise<ServiceResult<{ account: AccountPublic; authToken: string }>> {
  const uCheck = validateUsername(params.username);
  if (!uCheck.ok) return { ok: false, status: 400, error: uCheck.error };
  const pCheck = validatePassword(params.password);
  if (!pCheck.ok) return { ok: false, status: 400, error: pCheck.error };

  const userId = `u_${randomId(12)}`;
  const claimed = await kvHSetNX(USERNAMES_HASH, uCheck.lower, userId);
  if (!claimed) {
    return { ok: false, status: 409, error: 'Dieser Benutzername ist bereits vergeben.' };
  }

  try {
    const { salt, hash } = await hashPassword(pCheck.password);
    const now = Date.now();
    const acc: StoredAccount = {
      id: userId,
      username: uCheck.username,
      usernameLower: uCheck.lower,
      displayName: sanitizeDisplayName(params.displayName, uCheck.username),
      passwordSalt: salt,
      passwordHash: hash,
      color: normalizeColor(params.color, PLAYER_COLORS[crypto.randomInt(0, PLAYER_COLORS.length)]),
      avatar: DEFAULT_LOBBY_AVATAR,
      useCustomAvatar: false,
      unlockedRewards: [],
      achievements: [],
      scratchTickets: [],
      bonusStars: 0,
      pearls: 0,
      xp: 0,
      showLevelInGame: true,
      wheelStreak: 0,
      questProgress: {},
      battlePassSeasonId: BATTLE_PASS_SEASON_ID,
      claimedBattlePassTiers: [],
      stats: defaultStats(),
      isAdmin: isPrimaryAdminUsername(uCheck.lower),
      banned: false,
      createdAt: now,
    };
    grantScratchTickets(acc, 1, 'Willkommens-Los', now);
    await saveAccount(acc);
    const authToken = await createSession(acc.id);
    return { ok: true, data: { account: toPublicAccount(acc, now), authToken } };
  } catch (err) {
    await kvHDel(USERNAMES_HASH, uCheck.lower).catch(() => {});
    throw err;
  }
}

export async function loginAccount(params: {
  username: unknown;
  password: unknown;
}): Promise<ServiceResult<{ account: AccountPublic; authToken: string }>> {
  const lower = String(params.username ?? '').trim().toLowerCase();
  const password = String(params.password ?? '');
  if (!lower || !password) {
    return { ok: false, status: 400, error: 'Benutzername und Passwort eingeben.' };
  }
  const userId = await kvHGet(USERNAMES_HASH, lower);
  if (!userId) {
    return { ok: false, status: 401, error: 'Benutzername oder Passwort falsch.' };
  }
  const acc = await loadAccountById(userId);
  if (!acc) {
    return { ok: false, status: 401, error: 'Benutzername oder Passwort falsch.' };
  }
  const valid = await verifyPassword(password, acc.passwordSalt, acc.passwordHash);
  if (!valid) {
    return { ok: false, status: 401, error: 'Benutzername oder Passwort falsch.' };
  }
  if (acc.banned && !isPrimaryAdminUsername(acc.usernameLower)) {
    return { ok: false, status: 403, error: 'Dieses Konto wurde von einem Administrator gesperrt.' };
  }
  if (isPrimaryAdminUsername(acc.usernameLower) && (!acc.isAdmin || acc.banned)) {
    acc.isAdmin = true;
    acc.banned = false;
    await saveAccount(acc);
  }
  const authToken = await createSession(acc.id);
  return { ok: true, data: { account: toPublicAccount(acc), authToken } };
}

export async function getMeAccount(
  token: string | undefined
): Promise<ServiceResult<{ account: AccountPublic; authToken: string }>> {
  if (!token) return { ok: false, status: 401, error: 'Nicht angemeldet.' };
  const acc = await resolveSessionAccount(token);
  if (!acc) return { ok: false, status: 401, error: 'Sitzung abgelaufen.' };
  return { ok: true, data: { account: toPublicAccount(acc), authToken: token } };
}

export async function deleteOwnAccount(
  token: string | undefined,
  password: unknown
): Promise<ServiceResult<null>> {
  const acc = await resolveSessionAccount(token);
  if (!acc) return { ok: false, status: 401, error: 'Nicht angemeldet.' };
  const valid = await verifyPassword(String(password ?? ''), acc.passwordSalt, acc.passwordHash);
  if (!valid) return { ok: false, status: 403, error: 'Passwort ist falsch.' };
  await purgeAccount(acc);
  await revokeSession(token);
  return { ok: true, data: null };
}

async function purgeAccount(acc: StoredAccount): Promise<void> {
  if (acc.customAvatarId) {
    await kvHDel(AVATARS_HASH, acc.customAvatarId).catch(() => {});
  }
  const friendsMap = await kvHGetAll(`kt:friends:${acc.id}`);
  for (const fid of Object.keys(friendsMap)) {
    await kvHDel(`kt:friends:${fid}`, acc.id).catch(() => {});
    const fAcc = await loadAccountById(fid);
    if (fAcc) {
      const rem = await kvHGetAll(`kt:friends:${fid}`);
      fAcc.stats.friendsCount = Object.keys(rem).length;
      await saveAccount(fAcc);
    }
  }
  await kvDel(`kt:friends:${acc.id}`).catch(() => {});
  await kvDel(`kt:freq:${acc.id}`).catch(() => {});
  await kvDel(`kt:invites:${acc.id}`).catch(() => {});
  await kvHDel(USERNAMES_HASH, acc.usernameLower).catch(() => {});
  await kvHDel(USERS_HASH, acc.id).catch(() => {});
}

export async function updateAccountProfile(
  token: string | undefined,
  patch: Record<string, unknown>
): Promise<ServiceResult<{ account: AccountPublic }>> {
  const acc = await resolveSessionAccount(token);
  if (!acc) return { ok: false, status: 401, error: 'Nicht angemeldet.' };

  if (patch.displayName !== undefined) {
    acc.displayName = sanitizeDisplayName(patch.displayName, acc.displayName);
  }
  if (patch.color !== undefined) {
    acc.color = normalizeColor(patch.color, acc.color);
  }
  if (patch.avatar !== undefined) {
    const candidate = String(patch.avatar).trim() as AvatarId;
    const isBase = LOBBY_BASE_AVATAR_SET.has(candidate);
    const isUnlocked =
      UNLOCKABLE_AVATAR_SET.has(candidate) && hasUnlockedAvatar(acc.unlockedRewards, candidate);
    if (isBase || isUnlocked) {
      acc.avatar = candidate;
    } else {
      return { ok: false, status: 400, error: 'Dieses Icon ist nicht verfügbar.' };
    }
  }
  if (typeof patch.useCustomAvatar === 'boolean') {
    acc.useCustomAvatar = patch.useCustomAvatar && Boolean(acc.customAvatarId);
  }
  if (patch.equippedPet !== undefined) {
    if (patch.equippedPet === null || patch.equippedPet === '') {
      acc.equippedPet = undefined;
    } else {
      const pet = String(patch.equippedPet) as PetId;
      if (VALID_PET_IDS.has(pet) && hasUnlockedPet(acc.unlockedRewards, pet)) {
        acc.equippedPet = pet;
      } else {
        return { ok: false, status: 400, error: 'Dieses Haustier ist noch nicht freigeschaltet.' };
      }
    }
  }
  if (patch.avatarAnimation !== undefined) {
    if (patch.avatarAnimation === null || patch.avatarAnimation === '') {
      acc.avatarAnimation = undefined;
    } else {
      const anim = String(patch.avatarAnimation) as AvatarAnimationId;
      if (VALID_ANIMATION_IDS.has(anim) && hasUnlockedAnimation(acc.unlockedRewards, anim)) {
        acc.avatarAnimation = anim;
      } else {
        return { ok: false, status: 400, error: 'Diese Animation ist noch nicht freigeschaltet.' };
      }
    }
  }
  if (patch.avatarFrame !== undefined) {
    if (patch.avatarFrame === null || patch.avatarFrame === '') {
      acc.avatarFrame = undefined;
    } else {
      const frame = String(patch.avatarFrame) as AvatarFrameId;
      if (VALID_FRAME_IDS.has(frame) && hasUnlockedFrame(acc.unlockedRewards, frame)) {
        acc.avatarFrame = frame;
      } else {
        return { ok: false, status: 400, error: 'Dieser Rahmen ist noch nicht freigeschaltet.' };
      }
    }
  }
  if (patch.equippedTitle !== undefined) {
    if (patch.equippedTitle === null || patch.equippedTitle === '') {
      acc.equippedTitle = undefined;
    } else {
      const title = String(patch.equippedTitle) as PlayerTitleId;
      if (VALID_TITLE_IDS.has(title) && hasUnlockedTitle(acc.unlockedRewards, title)) {
        acc.equippedTitle = title;
      } else {
        return { ok: false, status: 400, error: 'Dieser Titel ist noch nicht freigeschaltet.' };
      }
    }
  }
  if (patch.equippedBanner !== undefined) {
    if (patch.equippedBanner === null || patch.equippedBanner === '') {
      acc.equippedBanner = undefined;
    } else {
      const banner = String(patch.equippedBanner) as ProfileBannerId;
      if (VALID_BANNER_IDS.has(banner) && hasUnlockedBanner(acc.unlockedRewards, banner)) {
        acc.equippedBanner = banner;
      } else {
        return { ok: false, status: 400, error: 'Dieser Banner ist noch nicht freigeschaltet.' };
      }
    }
  }
  if (typeof patch.showLevelInGame === 'boolean') {
    acc.showLevelInGame = patch.showLevelInGame;
  }

  await saveAccount(acc);
  return { ok: true, data: { account: toPublicAccount(acc) } };
}

function detectImageMime(buf: Buffer): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

export async function uploadAccountAvatar(
  token: string | undefined,
  dataUrlOrBase64: unknown
): Promise<ServiceResult<{ account: AccountPublic }>> {
  const acc = await resolveSessionAccount(token);
  if (!acc) return { ok: false, status: 401, error: 'Nicht angemeldet.' };
  const raw = String(dataUrlOrBase64 ?? '').trim();
  const base64 = raw.startsWith('data:') ? raw.slice(raw.indexOf(',') + 1) : raw;
  if (!base64 || base64.length > Math.ceil((MAX_AVATAR_BYTES * 4) / 3) + 64) {
    return { ok: false, status: 400, error: 'Bild ist zu groß (max. 256 KB).' };
  }
  let buf: Buffer;
  try {
    buf = Buffer.from(base64, 'base64');
  } catch {
    return { ok: false, status: 400, error: 'Ungültige Bilddaten.' };
  }
  if (buf.length === 0 || buf.length > MAX_AVATAR_BYTES) {
    return { ok: false, status: 400, error: 'Bild ist zu groß (max. 256 KB).' };
  }
  const mime = detectImageMime(buf);
  if (!mime) {
    return { ok: false, status: 400, error: 'Nur PNG, JPEG oder WebP sind erlaubt.' };
  }

  const avatarId = acc.customAvatarId || `av_${randomId(10)}`;
  const version = randomId(5);
  const stored: StoredAvatar = {
    mime,
    dataBase64: buf.toString('base64'),
    ownerId: acc.id,
    updatedAt: Date.now(),
  };
  await kvHSet(AVATARS_HASH, avatarId, JSON.stringify(stored));
  acc.customAvatarId = avatarId;
  acc.customAvatarVersion = version;
  acc.useCustomAvatar = true;
  await saveAccount(acc);
  return { ok: true, data: { account: toPublicAccount(acc) } };
}

export async function removeAccountAvatar(
  token: string | undefined
): Promise<ServiceResult<{ account: AccountPublic }>> {
  const acc = await resolveSessionAccount(token);
  if (!acc) return { ok: false, status: 401, error: 'Nicht angemeldet.' };
  if (acc.customAvatarId) {
    await kvHDel(AVATARS_HASH, acc.customAvatarId).catch(() => {});
  }
  acc.customAvatarId = undefined;
  acc.customAvatarVersion = undefined;
  acc.useCustomAvatar = false;
  await saveAccount(acc);
  return { ok: true, data: { account: toPublicAccount(acc) } };
}

export async function getStoredAvatarBinary(
  avatarId: string
): Promise<{ mime: string; buffer: Buffer } | null> {
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(avatarId)) return null;
  const raw = await kvHGet(AVATARS_HASH, avatarId);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StoredAvatar;
    if (!parsed?.mime || !parsed?.dataBase64) return null;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(parsed.mime)) return null;
    return { mime: parsed.mime, buffer: Buffer.from(parsed.dataBase64, 'base64') };
  } catch {
    return null;
  }
}

// === Scratch Tickets, Wheel, Quests, Battle Pass ===

export async function scratchAccountTicket(
  token: string | undefined,
  ticketId: unknown
): Promise<ServiceResult<{ account: AccountPublic; ticket: ScratchTicket; reward: RewardDefinition | null }>> {
  const acc = await resolveSessionAccount(token);
  if (!acc) return { ok: false, status: 401, error: 'Nicht angemeldet.' };
  const id = String(ticketId ?? '').trim();
  const ticket = acc.scratchTickets.find((t) => t.id === id);
  if (!ticket) return { ok: false, status: 404, error: 'Rubbellos nicht gefunden.' };
  if (ticket.scratched) {
    return {
      ok: true,
      data: {
        account: toPublicAccount(acc),
        ticket,
        reward: ticket.rewardId ? REWARD_BY_ID[ticket.rewardId] ?? null : null,
      },
    };
  }

  const now = Date.now();
  const isWelcome = ticket.reason === 'Willkommens-Los';
  const roll = secureRandomUnit();
  const dudCutoff = isWelcome ? 0.2 : 0.38;
  const pearlCutoff = isWelcome ? 0.45 : 0.58;
  const xpCutoff = isWelcome ? 0.65 : 0.78;

  ticket.scratched = true;
  ticket.scratchedAt = now;
  let picked: RewardDefinition | null = null;

  if (roll < dudCutoff) {
    ticket.dud = true;
  } else if (roll < pearlCutoff) {
    const pearls = isWelcome ? 15 + crypto.randomInt(0, 11) : 10 + crypto.randomInt(0, 11);
    ticket.pearlsGained = pearls;
    acc.pearls += pearls;
  } else if (roll < xpCutoff) {
    const xp = isWelcome ? 25 + crypto.randomInt(0, 16) : 20 + crypto.randomInt(0, 16);
    ticket.xpGained = xp;
    acc.xp += xp;
  } else {
    const owned = new Set(acc.unlockedRewards);
    const pool = REWARD_CATALOG.filter(
      (r) => !owned.has(r.id) && (r.source === 'scratch' || r.source === 'any')
    );
    const fallbackPool =
      pool.length > 0
        ? pool
        : REWARD_CATALOG.filter(
            (r) => !owned.has(r.id) && r.source !== 'wheel' && r.source !== 'battle_pass'
          );
    picked = pickWeightedReward(fallbackPool, secureRandomUnit);
    if (picked) {
      ticket.rewardId = picked.id;
      acc.unlockedRewards.push(picked.id);
    } else {
      ticket.bonusStar = true;
      ticket.pearlsGained = 40;
      acc.bonusStars += 1;
      acc.pearls += 40;
    }
  }

  acc.stats.ticketsScratched += 1;
  pruneOldQuestProgress(acc, now);
  incrementQuestMetric(acc, 'tickets_scratched', 1, now);
  evaluateAchievements(acc, now);
  await saveAccount(acc);
  return { ok: true, data: { account: toPublicAccount(acc, now), ticket, reward: picked } };
}

export async function spinDailyWheel(token: string | undefined): Promise<ServiceResult<WheelSpinResult>> {
  const acc = await resolveSessionAccount(token);
  if (!acc) return { ok: false, status: 401, error: 'Nicht angemeldet.' };

  const now = Date.now();
  const today = getUtcDayKey(now);
  if (acc.lastWheelSpinDay === today) {
    return { ok: false, status: 409, error: 'Du hast heute schon am Glücksrad gedreht.' };
  }

  const yesterday = getPreviousUtcDayKey(now);
  acc.wheelStreak = acc.lastWheelSpinDay === yesterday ? acc.wheelStreak + 1 : 1;
  acc.lastWheelSpinDay = today;
  acc.stats.wheelSpins += 1;

  const { index: wedgeIndex, wedge } = pickWheelWedge(secureRandomUnit);
  let xpGained = wedge.xp ?? 0;
  let pearlsGained = wedge.pearls ?? 0;
  let ticketsGained = wedge.tickets ?? 0;
  const bonusStarsGained = wedge.bonusStars ?? 0;
  let reward: RewardDefinition | null = null;

  if (wedge.kind === 'special') {
    const owned = new Set(acc.unlockedRewards);
    const wheelPool = WHEEL_EXCLUSIVE_REWARDS.filter((r) => !owned.has(r.id));
    const anyPool = wheelPool.length > 0 ? wheelPool : REWARD_CATALOG.filter((r) => !owned.has(r.id));
    reward = pickWeightedReward(anyPool, secureRandomUnit);
    if (reward) {
      acc.unlockedRewards.push(reward.id);
    } else {
      ticketsGained += 1;
      pearlsGained += 60;
    }
  }

  const streakBonusTicket = acc.wheelStreak % WHEEL_STREAK_BONUS_INTERVAL === 0;
  if (streakBonusTicket) {
    ticketsGained += 1;
  }

  if (xpGained > 0) acc.xp += xpGained;
  if (pearlsGained > 0) acc.pearls += pearlsGained;
  if (bonusStarsGained > 0) acc.bonusStars += bonusStarsGained;
  if (ticketsGained > 0) {
    grantScratchTickets(acc, ticketsGained, 'Tägliches Glücksrad', now);
  }

  pruneOldQuestProgress(acc, now);
  incrementQuestMetric(acc, 'wheel_spins', 1, now);
  evaluateAchievements(acc, now);
  await saveAccount(acc);

  return {
    ok: true,
    data: {
      wedgeIndex,
      wedge,
      reward,
      xpGained,
      pearlsGained,
      ticketsGained,
      bonusStarsGained,
      streakBonusTicket,
      wheelStreak: acc.wheelStreak,
      account: toPublicAccount(acc, now),
    },
  };
}

export async function playDailyShellGame(
  token: string | undefined,
  pickedIndexRaw: unknown
): Promise<ServiceResult<ShellGameResult>> {
  const acc = await resolveSessionAccount(token);
  if (!acc) return { ok: false, status: 401, error: 'Nicht angemeldet.' };
  const pickedIndex = Math.floor(Number(pickedIndexRaw));
  if (!Number.isFinite(pickedIndex) || pickedIndex < 0 || pickedIndex > 2) {
    return { ok: false, status: 400, error: 'Bitte wähle eine der drei Muscheln.' };
  }

  const now = Date.now();
  const today = getUtcDayKey(now);
  if (acc.lastShellGameDay === today) {
    return { ok: false, status: 409, error: 'Du hast heute schon nach Muscheln getaucht.' };
  }

  const smallPearls = 12 + crypto.randomInt(0, 9);
  const prizeRoll = secureRandomUnit();
  let mainShell: ShellOutcome;
  if (prizeRoll < 0.09) {
    const owned = new Set(acc.unlockedRewards);
    const pool = REWARD_CATALOG.filter(
      (r) => !owned.has(r.id) && (r.source === 'shell' || r.source === 'any')
    );
    const pickedReward = pickWeightedReward(pool, secureRandomUnit);
    if (pickedReward) {
      mainShell = { kind: 'reward', label: pickedReward.label, reward: pickedReward };
    } else {
      const big = 40 + crypto.randomInt(0, 21);
      mainShell = { kind: 'pearls', label: `+${big} Perlen`, pearls: big };
    }
  } else if (prizeRoll < 0.34) {
    mainShell = { kind: 'ticket', label: '1 Rubbellos', tickets: 1 };
  } else {
    const big = 35 + crypto.randomInt(0, 26);
    mainShell = { kind: 'pearls', label: `+${big} Perlen`, pearls: big };
  }

  const shells: ShellOutcome[] = [
    { kind: 'dud', label: 'Leere Muschel' },
    { kind: 'pearls', label: `+${smallPearls} Perlen`, pearls: smallPearls },
    mainShell,
  ];
  for (let i = shells.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [shells[i], shells[j]] = [shells[j], shells[i]];
  }

  const picked = shells[pickedIndex];
  let pearlsGained = 0;
  let ticketsGained = 0;
  let reward: RewardDefinition | null = null;

  if (picked.kind === 'pearls' && picked.pearls) {
    pearlsGained = picked.pearls;
    acc.pearls += pearlsGained;
  } else if (picked.kind === 'ticket' && picked.tickets) {
    ticketsGained = grantScratchTickets(acc, picked.tickets, 'Muschel-Tauchen', now);
  } else if (picked.kind === 'reward' && picked.reward) {
    reward = picked.reward;
    if (!acc.unlockedRewards.includes(reward.id)) {
      acc.unlockedRewards.push(reward.id);
    }
  }

  acc.lastShellGameDay = today;
  await saveAccount(acc);

  return {
    ok: true,
    data: {
      pickedIndex,
      shells,
      picked,
      pearlsGained,
      ticketsGained,
      reward,
      account: toPublicAccount(acc, now),
    },
  };
}

export async function openTreasureChest(
  token: string | undefined,
  tierRaw: unknown
): Promise<ServiceResult<ChestOpenResult>> {
  const acc = await resolveSessionAccount(token);
  if (!acc) return { ok: false, status: 401, error: 'Nicht angemeldet.' };
  const tier = tierRaw === 'coral' || tierRaw === 'abyss' ? (tierRaw as ChestTierId) : null;
  if (!tier) return { ok: false, status: 400, error: 'Unbekannte Schatztruhe.' };

  const def = CHEST_CATALOG[tier];
  if (acc.pearls < def.cost) {
    return {
      ok: false,
      status: 400,
      error: `Du brauchst ${def.cost} Perlen (aktuell ${acc.pearls}).`,
    };
  }

  const now = Date.now();
  acc.pearls -= def.cost;
  const owned = new Set(acc.unlockedRewards);
  const chestPool = REWARD_CATALOG.filter(
    (r) => !owned.has(r.id) && r.source !== 'wheel' && r.source !== 'battle_pass'
  );

  let kind: ChestOpenResult['kind'] = 'pearls';
  let label = '';
  let reward: RewardDefinition | null = null;
  let ticketsGained = 0;
  let pearlsGained = 0;
  let xpGained = 0;
  let duplicateFallback = false;

  if (tier === 'abyss') {
    reward = pickWeightedReward(chestPool, secureRandomUnit, {
      selten: 64,
      episch: 30,
      legendaer: 6,
    });
    if (reward) {
      acc.unlockedRewards.push(reward.id);
      kind = 'reward';
      label = reward.label;
    } else {
      duplicateFallback = true;
      kind = 'ticket';
      ticketsGained = grantScratchTickets(acc, 2, 'Tiefseetruhe (Ersatz)', now);
      acc.bonusStars += 1;
      label = '2 Rubbellose + 1★';
    }
  } else {
    const roll = secureRandomUnit();
    if (roll < 0.36) {
      const coralPool = REWARD_CATALOG.filter(
        (r) => !owned.has(r.id) && (r.source === 'chest' || r.source === 'any' || r.source === 'scratch')
      );
      reward = pickWeightedReward(
        coralPool.length > 0 ? coralPool : chestPool,
        secureRandomUnit,
        { selten: 78, episch: 19, legendaer: 3 }
      );
      if (reward) {
        acc.unlockedRewards.push(reward.id);
        kind = 'reward';
        label = reward.label;
      } else {
        duplicateFallback = true;
        kind = 'ticket';
        ticketsGained = grantScratchTickets(acc, 1, 'Korallentruhe (Ersatz)', now);
        label = '1 Rubbellos';
      }
    } else if (roll < 0.58) {
      kind = 'ticket';
      ticketsGained = grantScratchTickets(acc, 1, 'Korallentruhe', now);
      label = '1 Rubbellos';
    } else if (roll < 0.8) {
      kind = 'xp';
      xpGained = 55 + crypto.randomInt(0, 36);
      acc.xp += xpGained;
      label = `+${xpGained} XP`;
    } else {
      kind = 'pearls';
      pearlsGained = 35 + crypto.randomInt(0, 26);
      acc.pearls += pearlsGained;
      label = `+${pearlsGained} Perlen`;
    }
  }

  evaluateAchievements(acc, now);
  await saveAccount(acc);

  return {
    ok: true,
    data: {
      tier,
      cost: def.cost,
      kind,
      label,
      reward,
      ticketsGained,
      pearlsGained,
      xpGained,
      duplicateFallback,
      account: toPublicAccount(acc, now),
    },
  };
}

export async function buyScratchTicket(
  token: string | undefined
): Promise<ServiceResult<{ account: AccountPublic; ticketsGained: number }>> {
  const acc = await resolveSessionAccount(token);
  if (!acc) return { ok: false, status: 401, error: 'Nicht angemeldet.' };
  if (acc.pearls < SCRATCH_TICKET_PEARL_COST) {
    return {
      ok: false,
      status: 400,
      error: `Du brauchst ${SCRATCH_TICKET_PEARL_COST} Perlen (aktuell ${acc.pearls}).`,
    };
  }
  const now = Date.now();
  const added = grantScratchTickets(acc, 1, 'Gegen Perlen getauscht', now);
  if (added <= 0) {
    return { ok: false, status: 400, error: 'Bitte rubble zuerst ein paar vorhandene Lose auf.' };
  }
  acc.pearls -= SCRATCH_TICKET_PEARL_COST;
  await saveAccount(acc);
  return { ok: true, data: { account: toPublicAccount(acc, now), ticketsGained: added } };
}

export async function claimAccountQuest(
  token: string | undefined,
  questId: unknown
): Promise<ServiceResult<{ account: AccountPublic; xpGained: number; ticketsGained: number; pearlsGained: number }>> {
  const acc = await resolveSessionAccount(token);
  if (!acc) return { ok: false, status: 401, error: 'Nicht angemeldet.' };
  const id = String(questId ?? '').trim();
  const now = Date.now();
  const quests = buildActiveQuests(acc, now);
  const quest = quests.find((q) => q.id === id);
  if (!quest) return { ok: false, status: 404, error: 'Quest nicht mehr aktiv.' };
  if (quest.claimed) return { ok: false, status: 409, error: 'Belohnung wurde bereits abgeholt.' };
  if (quest.progress < quest.target) {
    return { ok: false, status: 400, error: 'Quest ist noch nicht abgeschlossen.' };
  }

  acc.questProgress[id] = { progress: quest.target, claimed: true, claimedAt: now };
  acc.xp += quest.xpReward;
  const pearlsGained = quest.frequency === 'weekly' ? 20 : 10;
  acc.pearls += pearlsGained;
  const ticketsGained =
    quest.ticketReward > 0
      ? grantScratchTickets(acc, quest.ticketReward, `Quest: ${quest.title}`, now)
      : 0;
  acc.stats.questsCompleted += 1;
  evaluateAchievements(acc, now);
  await saveAccount(acc);

  return {
    ok: true,
    data: {
      account: toPublicAccount(acc, now),
      xpGained: quest.xpReward,
      ticketsGained,
      pearlsGained,
    },
  };
}

export async function claimAccountBattlePassTier(
  token: string | undefined,
  tierRaw: unknown
): Promise<ServiceResult<{ account: AccountPublic; reward: RewardDefinition | null; ticketsGained: number }>> {
  const acc = await resolveSessionAccount(token);
  if (!acc) return { ok: false, status: 401, error: 'Nicht angemeldet.' };
  const tier = Math.floor(Number(tierRaw));
  const def = BATTLE_PASS_BY_TIER[tier];
  if (!def) return { ok: false, status: 404, error: 'Ungültige Battle-Pass-Stufe.' };

  const { level } = computeLevelProgress(acc.xp);
  if (level < tier) {
    return { ok: false, status: 400, error: `Du brauchst mindestens Level ${tier}.` };
  }
  if (acc.claimedBattlePassTiers.includes(tier)) {
    return { ok: false, status: 409, error: 'Diese Stufe wurde bereits abgeholt.' };
  }

  const now = Date.now();
  acc.claimedBattlePassTiers.push(tier);
  acc.claimedBattlePassTiers.sort((a, b) => a - b);

  let reward: RewardDefinition | null = null;
  let ticketsGained = 0;
  if (def.rewardId && REWARD_BY_ID[def.rewardId]) {
    reward = REWARD_BY_ID[def.rewardId];
    if (!acc.unlockedRewards.includes(reward.id)) {
      acc.unlockedRewards.push(reward.id);
    } else {
      ticketsGained += grantScratchTickets(acc, 1, `Battle Pass St. ${tier} (Ersatz)`, now);
    }
  }
  if (def.tickets && def.tickets > 0) {
    ticketsGained += grantScratchTickets(acc, def.tickets, `Battle Pass St. ${tier}`, now);
  }
  await saveAccount(acc);
  return { ok: true, data: { account: toPublicAccount(acc, now), reward, ticketsGained } };
}

// === Social (Friends, Requests, Invites, H2H) ===

function h2hKey(a: string, b: string): string {
  return a < b ? `kt:h2h:${a}:${b}` : `kt:h2h:${b}:${a}`;
}

async function getH2HForViewer(viewerId: string, otherId: string): Promise<H2HRecord> {
  const raw = await kvGet(h2hKey(viewerId, otherId));
  if (!raw) return { wins: 0, losses: 0, matches: 0, updatedAt: 0 };
  try {
    const data = JSON.parse(raw) as { winsBy?: Record<string, number>; matches?: number; updatedAt?: number };
    const wins = Number(data.winsBy?.[viewerId] ?? 0);
    const losses = Number(data.winsBy?.[otherId] ?? 0);
    return { wins, losses, matches: Number(data.matches ?? wins + losses), updatedAt: Number(data.updatedAt ?? 0) };
  } catch {
    return { wins: 0, losses: 0, matches: 0, updatedAt: 0 };
  }
}

async function recordH2HWin(winnerId: string, loserId: string): Promise<void> {
  if (!winnerId || !loserId || winnerId === loserId) return;
  const key = h2hKey(winnerId, loserId);
  const raw = await kvGet(key);
  let winsBy: Record<string, number> = {};
  let matches = 0;
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as { winsBy?: Record<string, number>; matches?: number };
      winsBy = parsed.winsBy ?? {};
      matches = Number(parsed.matches ?? 0);
    } catch {}
  }
  winsBy[winnerId] = Number(winsBy[winnerId] ?? 0) + 1;
  await kvSet(key, JSON.stringify({ winsBy, matches: matches + 1, updatedAt: Date.now() }));
}

export async function getSocialSnapshot(token: string | undefined): Promise<ServiceResult<SocialSnapshot>> {
  const acc = await resolveSessionAccount(token);
  if (!acc) return { ok: false, status: 401, error: 'Nicht angemeldet.' };
  const now = Date.now();

  const [friendsRaw, freqRaw, invRaw] = await Promise.all([
    kvHGetAll(`kt:friends:${acc.id}`),
    kvHGetAll(`kt:freq:${acc.id}`),
    kvHGetAll(`kt:invites:${acc.id}`),
  ]);

  const friends: FriendSummary[] = [];
  for (const [fid, sinceStr] of Object.entries(friendsRaw)) {
    const fAcc = await loadAccountById(fid);
    if (!fAcc || fAcc.banned) continue;
    const h2h = await getH2HForViewer(acc.id, fid);
    friends.push({
      ...toMiniProfile(fAcc),
      since: Number(sinceStr) || 0,
      h2h,
    });
  }
  friends.sort((a, b) => a.displayName.localeCompare(b.displayName, 'de'));

  const incomingRequests: FriendRequestRecord[] = [];
  const outgoingRequests: FriendRequestRecord[] = [];
  for (const raw of Object.values(freqRaw)) {
    try {
      const req = JSON.parse(raw) as StoredFriendRequest;
      const fromAcc = await loadAccountById(req.fromUserId);
      const toAcc = await loadAccountById(req.toUserId);
      if (!fromAcc || !toAcc) continue;
      const record: FriendRequestRecord = {
        id: req.id,
        from: toMiniProfile(fromAcc),
        to: toMiniProfile(toAcc),
        createdAt: req.createdAt,
      };
      if (req.toUserId === acc.id) incomingRequests.push(record);
      else if (req.fromUserId === acc.id) outgoingRequests.push(record);
    } catch {}
  }

  const incomingInvites: RoomInviteRecord[] = [];
  for (const [invId, raw] of Object.entries(invRaw)) {
    try {
      const inv = JSON.parse(raw) as StoredRoomInvite;
      if (inv.expiresAt <= now) {
        await kvHDel(`kt:invites:${acc.id}`, invId).catch(() => {});
        continue;
      }
      const fromAcc = await loadAccountById(inv.fromUserId);
      if (!fromAcc) continue;
      incomingInvites.push({
        id: inv.id,
        roomCode: inv.roomCode,
        kind: inv.kind,
        from: toMiniProfile(fromAcc),
        toUserId: inv.toUserId,
        createdAt: inv.createdAt,
        expiresAt: inv.expiresAt,
      });
    } catch {}
  }
  incomingInvites.sort((a, b) => b.createdAt - a.createdAt);

  return { ok: true, data: { friends, incomingRequests, outgoingRequests, incomingInvites } };
}

export async function searchAccounts(
  token: string | undefined,
  queryRaw: string
): Promise<ServiceResult<{ users: UserMiniProfile[] }>> {
  const me = await resolveSessionAccount(token);
  if (!me) return { ok: false, status: 401, error: 'Nicht angemeldet.' };
  const q = queryRaw.trim().toLowerCase();
  if (q.length < 2) return { ok: true, data: { users: [] } };
  const all = await kvHGetAll(USERS_HASH);
  const matches: Array<{ user: UserMiniProfile; score: number }> = [];
  for (const raw of Object.values(all)) {
    try {
      const u = JSON.parse(raw) as StoredAccount;
      if (!u || u.id === me.id || u.banned) continue;
      const ul = (u.usernameLower || u.username || '').toLowerCase();
      const dl = (u.displayName || '').toLowerCase();
      if (ul === q || dl === q) matches.push({ user: toMiniProfile(u), score: 0 });
      else if (ul.startsWith(q) || dl.startsWith(q)) matches.push({ user: toMiniProfile(u), score: 1 });
      else if (ul.includes(q) || dl.includes(q)) matches.push({ user: toMiniProfile(u), score: 2 });
    } catch {}
  }
  matches.sort((a, b) => a.score - b.score || a.user.username.localeCompare(b.user.username));
  return { ok: true, data: { users: matches.slice(0, 12).map((m) => m.user) } };
}

export async function sendFriendRequest(
  token: string | undefined,
  targetRaw: { targetUserId?: unknown; username?: unknown }
): Promise<ServiceResult<SocialSnapshot>> {
  const me = await resolveSessionAccount(token);
  if (!me) return { ok: false, status: 401, error: 'Nicht angemeldet.' };
  let targetId = String(targetRaw.targetUserId ?? '').trim();
  if (!targetId && targetRaw.username) {
    targetId = (await kvHGet(USERNAMES_HASH, String(targetRaw.username).trim().toLowerCase())) ?? '';
  }
  if (!targetId || targetId === me.id) {
    return { ok: false, status: 400, error: 'Ungültiges Zielkonto.' };
  }
  const target = await loadAccountById(targetId);
  if (!target || target.banned) {
    return { ok: false, status: 404, error: 'Spieler nicht gefunden.' };
  }
  const existingFriend = await kvHGet(`kt:friends:${me.id}`, target.id);
  if (existingFriend) {
    return { ok: false, status: 409, error: 'Ihr seid bereits befreundet.' };
  }

  const myReqs = await kvHGetAll(`kt:freq:${me.id}`);
  for (const raw of Object.values(myReqs)) {
    try {
      const r = JSON.parse(raw) as StoredFriendRequest;
      if (r.fromUserId === me.id && r.toUserId === target.id) {
        return { ok: false, status: 409, error: 'Anfrage wurde bereits gesendet.' };
      }
      if (r.fromUserId === target.id && r.toUserId === me.id) {
        return respondFriendRequest(token, r.id, true);
      }
    } catch {}
  }

  const req: StoredFriendRequest = {
    id: `fr_${randomId(9)}`,
    fromUserId: me.id,
    toUserId: target.id,
    createdAt: Date.now(),
  };
  await Promise.all([
    kvHSet(`kt:freq:${me.id}`, req.id, JSON.stringify(req)),
    kvHSet(`kt:freq:${target.id}`, req.id, JSON.stringify(req)),
  ]);
  return getSocialSnapshot(token);
}

export async function respondFriendRequest(
  token: string | undefined,
  requestId: unknown,
  accept: boolean
): Promise<ServiceResult<SocialSnapshot>> {
  const me = await resolveSessionAccount(token);
  if (!me) return { ok: false, status: 401, error: 'Nicht angemeldet.' };
  const id = String(requestId ?? '').trim();
  const raw = await kvHGet(`kt:freq:${me.id}`, id);
  if (!raw) return { ok: false, status: 404, error: 'Anfrage nicht gefunden.' };
  const req = JSON.parse(raw) as StoredFriendRequest;
  if (req.toUserId !== me.id) {
    return { ok: false, status: 403, error: 'Keine Berechtigung.' };
  }
  await Promise.all([
    kvHDel(`kt:freq:${me.id}`, id),
    kvHDel(`kt:freq:${req.fromUserId}`, id),
  ]);
  if (accept) {
    const now = Date.now();
    await Promise.all([
      kvHSet(`kt:friends:${me.id}`, req.fromUserId, String(now)),
      kvHSet(`kt:friends:${req.fromUserId}`, me.id, String(now)),
    ]);
    for (const uid of [me.id, req.fromUserId]) {
      const u = await loadAccountById(uid);
      if (u) {
        const fmap = await kvHGetAll(`kt:friends:${uid}`);
        u.stats.friendsCount = Object.keys(fmap).length;
        evaluateAchievements(u, now);
        await saveAccount(u);
      }
    }
  }
  return getSocialSnapshot(token);
}

export async function cancelFriendRequest(
  token: string | undefined,
  requestId: unknown
): Promise<ServiceResult<SocialSnapshot>> {
  const me = await resolveSessionAccount(token);
  if (!me) return { ok: false, status: 401, error: 'Nicht angemeldet.' };
  const id = String(requestId ?? '').trim();
  const raw = await kvHGet(`kt:freq:${me.id}`, id);
  if (raw) {
    const req = JSON.parse(raw) as StoredFriendRequest;
    if (req.fromUserId === me.id) {
      await Promise.all([
        kvHDel(`kt:freq:${me.id}`, id),
        kvHDel(`kt:freq:${req.toUserId}`, id),
      ]);
    }
  }
  return getSocialSnapshot(token);
}

export async function removeFriend(
  token: string | undefined,
  friendId: unknown
): Promise<ServiceResult<SocialSnapshot>> {
  const me = await resolveSessionAccount(token);
  if (!me) return { ok: false, status: 401, error: 'Nicht angemeldet.' };
  const fid = String(friendId ?? '').trim();
  if (!fid) return { ok: false, status: 400, error: 'Ungültige Freundes-ID.' };
  await Promise.all([
    kvHDel(`kt:friends:${me.id}`, fid),
    kvHDel(`kt:friends:${fid}`, me.id),
  ]);
  for (const uid of [me.id, fid]) {
    const u = await loadAccountById(uid);
    if (u) {
      const fmap = await kvHGetAll(`kt:friends:${uid}`);
      u.stats.friendsCount = Object.keys(fmap).length;
      await saveAccount(u);
    }
  }
  return getSocialSnapshot(token);
}

export async function sendRoomInvite(
  token: string | undefined,
  params: { toUserId: unknown; roomCode: unknown; kind?: unknown }
): Promise<ServiceResult<{ inviteId: string }>> {
  const me = await resolveSessionAccount(token);
  if (!me) return { ok: false, status: 401, error: 'Nicht angemeldet.' };
  const toUserId = String(params.toUserId ?? '').trim();
  const roomCode = String(params.roomCode ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  const kind: RoomInviteKind = params.kind === 'duel_1v1' ? 'duel_1v1' : 'lobby';
  if (!toUserId || !roomCode) {
    return { ok: false, status: 400, error: 'Ziel und Raumcode erforderlich.' };
  }
  const isFriend = await kvHGet(`kt:friends:${me.id}`, toUserId);
  if (!isFriend) {
    return { ok: false, status: 403, error: 'Du kannst nur Freunde einladen.' };
  }
  const now = Date.now();
  const inv: StoredRoomInvite = {
    id: `inv_${randomId(9)}`,
    roomCode,
    kind,
    fromUserId: me.id,
    toUserId,
    createdAt: now,
    expiresAt: now + INVITE_TTL_MS,
  };
  await kvHSet(`kt:invites:${toUserId}`, inv.id, JSON.stringify(inv));
  return { ok: true, data: { inviteId: inv.id } };
}

export async function respondRoomInvite(
  token: string | undefined,
  inviteId: unknown,
  accept: boolean
): Promise<ServiceResult<{ roomCode?: string; social: SocialSnapshot }>> {
  const me = await resolveSessionAccount(token);
  if (!me) return { ok: false, status: 401, error: 'Nicht angemeldet.' };
  const id = String(inviteId ?? '').trim();
  const raw = await kvHGet(`kt:invites:${me.id}`, id);
  await kvHDel(`kt:invites:${me.id}`, id).catch(() => {});
  let roomCode: string | undefined;
  if (raw && accept) {
    const inv = JSON.parse(raw) as StoredRoomInvite;
    if (inv.expiresAt > Date.now()) {
      roomCode = inv.roomCode;
    } else {
      const snap = await getSocialSnapshot(token);
      return {
        ok: false,
        status: 410,
        error: 'Einladung ist abgelaufen.',
        data: snap.data ? { social: snap.data } : undefined,
      };
    }
  }
  const snap = await getSocialSnapshot(token);
  return { ok: true, data: { roomCode, social: snap.data! } };
}

// === Match Outcome Hook ===

export async function recordAccountMatchOutcome(params: {
  teamMode: boolean;
  winningTeam?: TeamId;
  participants: Array<{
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
  }>;
}): Promise<void> {
  const now = Date.now();
  const verified = params.participants.filter((p) => typeof p.accountId === 'string' && p.accountId);
  if (verified.length === 0) return;

  for (const p of verified) {
    try {
      const acc = await loadAccountById(p.accountId!);
      if (!acc || acc.banned) continue;
      pruneOldQuestProgress(acc, now);

      const won = Boolean(p.isWinner);
      const words = Math.max(0, Math.floor(p.correctWordsTotal || 0));
      const krillions = Math.max(0, Math.floor(p.krillionCount || 0));
      const jokers = Math.max(0, Math.floor(p.jokersUsedCount || 0));
      const depth = Math.max(0, Math.floor(p.depthMeters || 0));
      const streak = Math.max(0, Math.floor(p.bestStreak || 0));

      acc.stats.gamesPlayed += 1;
      if (won) acc.stats.gamesWon += 1;
      if (won && params.teamMode) acc.stats.teamWins += 1;
      acc.stats.correctWords += words;
      acc.stats.krillionHits += krillions;
      acc.stats.jokersUsed += jokers;
      if (streak > acc.stats.bestStreak) acc.stats.bestStreak = streak;
      if (depth > acc.stats.bestDepthMeters) acc.stats.bestDepthMeters = depth;
      if (typeof p.closestSaveMs === 'number' && p.closestSaveMs > 0 && p.closestSaveMs <= 1200) {
        acc.stats.clutchSaves += 1;
      }

      const matchXp = Math.min(120, 15 + (won ? 20 : 0) + words * 3 + krillions * 10);
      const matchPearls = Math.min(35, 8 + (won ? 8 : 0) + Math.floor(words / 2));
      acc.xp += matchXp;
      acc.pearls += matchPearls;

      // Grant bonus scratch ticket every 5th match played or every 3rd win with 2+ participants
      if (won && params.participants.length >= 2 && acc.stats.gamesWon % 3 === 0) {
        grantScratchTickets(acc, 1, 'Jeder 3. Sieg', now);
      } else if (acc.stats.gamesPlayed % 5 === 0) {
        grantScratchTickets(acc, 1, 'Jede 5. Partie', now);
      }

      incrementQuestMetric(acc, 'games_played', 1, now);
      if (won) incrementQuestMetric(acc, 'games_won', 1, now);
      if (won && params.teamMode) incrementQuestMetric(acc, 'team_wins', 1, now);
      if (words > 0) incrementQuestMetric(acc, 'correct_words', words, now);
      if (krillions > 0) incrementQuestMetric(acc, 'krillion_hits', krillions, now);
      if (jokers > 0) incrementQuestMetric(acc, 'jokers_used', jokers, now);
      if (depth >= 5000) incrementQuestMetric(acc, 'depth_5k', 1, now);

      evaluateAchievements(acc, now);
      await saveAccount(acc);
    } catch {}
  }

  // Update H2H between winners and losers
  if (verified.length >= 2) {
    const winners = verified.filter((p) => p.isWinner);
    const losers = verified.filter((p) => !p.isWinner);
    for (const w of winners) {
      for (const l of losers) {
        if (params.teamMode && w.team && l.team && w.team === l.team) continue;
        await recordH2HWin(w.accountId!, l.accountId!).catch(() => {});
      }
    }
  }
}

// === Admin APIs ===

async function requireAdmin(token: string | undefined): Promise<StoredAccount | null> {
  const acc = await resolveSessionAccount(token);
  if (!acc || !isAccountAdmin(acc)) return null;
  return acc;
}

export async function getAdminOverview(
  token: string | undefined
): Promise<ServiceResult<AdminOverviewPayload>> {
  const admin = await requireAdmin(token);
  if (!admin) return { ok: false, status: 403, error: 'Nur für Administratoren.' };

  const [usersRaw, leaderboard, recentMatches, blockedRaw] = await Promise.all([
    kvHGetAll(USERS_HASH),
    getLeaderboardAsync(60),
    getRecentMatchesAsync(40),
    kvHGetAll(BLOCKED_WORDS_HASH_KEY),
  ]);

  const accounts: AdminAccountRow[] = [];
  for (const raw of Object.values(usersRaw)) {
    try {
      const u = JSON.parse(raw) as StoredAccount;
      if (!u || !u.id) continue;
      const { level } = computeLevelProgress(u.xp || 0);
      const customUrl = getCustomAvatarUrl(u);
      const tickets = Array.isArray(u.scratchTickets) ? u.scratchTickets : [];
      accounts.push({
        id: u.id,
        username: u.username,
        displayName: u.displayName,
        color: u.color,
        avatar: u.avatar,
        customAvatarUrl: customUrl,
        hasCustomAvatar: Boolean(customUrl),
        level,
        xp: u.xp || 0,
        gamesPlayed: u.stats?.gamesPlayed || 0,
        gamesWon: u.stats?.gamesWon || 0,
        unscratchedTickets: tickets.filter((t) => !t.scratched).length,
        isAdmin: isAccountAdmin(u),
        isPrimaryAdmin: isPrimaryAdminUsername(u.usernameLower || u.username),
        banned: Boolean(u.banned),
        createdAt: u.createdAt || 0,
      });
    } catch {}
  }
  accounts.sort((a, b) => Number(b.isAdmin) - Number(a.isAdmin) || b.createdAt - a.createdAt);

  const blockedWords: BlockedWordEntry[] = [];
  for (const [key, raw] of Object.entries(blockedRaw)) {
    try {
      const parsed = JSON.parse(raw) as BlockedWordEntry;
      blockedWords.push({
        key,
        word: parsed.word || key,
        addedAt: parsed.addedAt || 0,
        addedBy: parsed.addedBy || 'Admin',
      });
    } catch {
      blockedWords.push({ key, word: key, addedAt: 0, addedBy: 'Admin' });
    }
  }
  blockedWords.sort((a, b) => b.addedAt - a.addedAt);

  return {
    ok: true,
    data: {
      accounts,
      leaderboard,
      recentMatches,
      blockedWords,
      storageMode: getStorageModeLabel(),
    },
  };
}

export async function adminSetBanned(
  token: string | undefined,
  targetUserId: unknown,
  banned: boolean
): Promise<ServiceResult<AdminOverviewPayload>> {
  const admin = await requireAdmin(token);
  if (!admin) return { ok: false, status: 403, error: 'Nur für Administratoren.' };
  const target = await loadAccountById(String(targetUserId ?? ''));
  if (!target) return { ok: false, status: 404, error: 'Konto nicht gefunden.' };
  if (isPrimaryAdminUsername(target.usernameLower)) {
    return { ok: false, status: 403, error: 'Der Haupt-Admin kann nicht gesperrt werden.' };
  }
  if (target.id === admin.id) {
    return { ok: false, status: 400, error: 'Du kannst dich nicht selbst sperren.' };
  }
  target.banned = Boolean(banned);
  await saveAccount(target);
  return getAdminOverview(token);
}

export async function adminSetAdmin(
  token: string | undefined,
  targetUserId: unknown,
  makeAdmin: boolean
): Promise<ServiceResult<AdminOverviewPayload>> {
  const admin = await requireAdmin(token);
  if (!admin) return { ok: false, status: 403, error: 'Nur für Administratoren.' };
  const target = await loadAccountById(String(targetUserId ?? ''));
  if (!target) return { ok: false, status: 404, error: 'Konto nicht gefunden.' };
  if (isPrimaryAdminUsername(target.usernameLower) && !makeAdmin) {
    return { ok: false, status: 403, error: 'Dem Haupt-Admin können keine Rechte entzogen werden.' };
  }
  target.isAdmin = Boolean(makeAdmin);
  await saveAccount(target);
  return getAdminOverview(token);
}

export async function adminGrantRewards(
  token: string | undefined,
  targetUserId: unknown,
  tickets: number,
  xp: number
): Promise<ServiceResult<AdminOverviewPayload>> {
  const admin = await requireAdmin(token);
  if (!admin) return { ok: false, status: 403, error: 'Nur für Administratoren.' };
  const target = await loadAccountById(String(targetUserId ?? ''));
  if (!target) return { ok: false, status: 404, error: 'Konto nicht gefunden.' };
  const safeTickets = Math.max(0, Math.min(20, Math.floor(Number(tickets) || 0)));
  const safeXp = Math.max(0, Math.min(10_000, Math.floor(Number(xp) || 0)));
  if (safeTickets > 0) grantScratchTickets(target, safeTickets, 'Admin-Geschenk');
  if (safeXp > 0) target.xp += safeXp;
  await saveAccount(target);
  return getAdminOverview(token);
}

export async function adminRemoveAvatar(
  token: string | undefined,
  targetUserId: unknown
): Promise<ServiceResult<AdminOverviewPayload>> {
  const admin = await requireAdmin(token);
  if (!admin) return { ok: false, status: 403, error: 'Nur für Administratoren.' };
  const target = await loadAccountById(String(targetUserId ?? ''));
  if (!target) return { ok: false, status: 404, error: 'Konto nicht gefunden.' };
  if (target.customAvatarId) {
    await kvHDel(AVATARS_HASH, target.customAvatarId).catch(() => {});
  }
  target.customAvatarId = undefined;
  target.customAvatarVersion = undefined;
  target.useCustomAvatar = false;
  await saveAccount(target);
  return getAdminOverview(token);
}

export async function adminDeleteAccount(
  token: string | undefined,
  targetUserId: unknown
): Promise<ServiceResult<AdminOverviewPayload>> {
  const admin = await requireAdmin(token);
  if (!admin) return { ok: false, status: 403, error: 'Nur für Administratoren.' };
  const target = await loadAccountById(String(targetUserId ?? ''));
  if (!target) return { ok: false, status: 404, error: 'Konto nicht gefunden.' };
  if (isPrimaryAdminUsername(target.usernameLower)) {
    return { ok: false, status: 403, error: 'Der Haupt-Admin kann nicht gelöscht werden.' };
  }
  if (target.id === admin.id) {
    return { ok: false, status: 400, error: 'Du kannst dich hier nicht selbst löschen.' };
  }
  await purgeAccount(target);
  return getAdminOverview(token);
}

export async function adminAddBlockedWord(
  token: string | undefined,
  wordRaw: unknown
): Promise<ServiceResult<AdminOverviewPayload>> {
  const admin = await requireAdmin(token);
  if (!admin) return { ok: false, status: 403, error: 'Nur für Administratoren.' };
  const word = String(wordRaw ?? '').trim().slice(0, 60);
  const key = normalizeBlockedWordKey(word);
  if (!key || key.length < 2) {
    return { ok: false, status: 400, error: 'Bitte ein gültiges Wort (mind. 2 Zeichen) eingeben.' };
  }
  const entry: BlockedWordEntry = {
    key,
    word,
    addedAt: Date.now(),
    addedBy: admin.username,
  };
  await kvHSet(BLOCKED_WORDS_HASH_KEY, key, JSON.stringify(entry));
  invalidateBlockedWordsCache();
  return getAdminOverview(token);
}

export async function adminRemoveBlockedWord(
  token: string | undefined,
  keyRaw: unknown
): Promise<ServiceResult<AdminOverviewPayload>> {
  const admin = await requireAdmin(token);
  if (!admin) return { ok: false, status: 403, error: 'Nur für Administratoren.' };
  const key = normalizeBlockedWordKey(String(keyRaw ?? ''));
  if (!key) return { ok: false, status: 400, error: 'Ungültiger Schlüssel.' };
  await kvHDel(BLOCKED_WORDS_HASH_KEY, key);
  invalidateBlockedWordsCache();
  return getAdminOverview(token);
}

export async function adminClearRecordWord(
  token: string | undefined,
  playerKey: unknown
): Promise<ServiceResult<AdminOverviewPayload>> {
  const admin = await requireAdmin(token);
  if (!admin) return { ok: false, status: 403, error: 'Nur für Administratoren.' };
  const key = String(playerKey ?? '').trim();
  if (!key) return { ok: false, status: 400, error: 'Ungültiger Spieler-Schlüssel.' };
  await clearPlayerBestWordAsync(key);
  return getAdminOverview(token);
}

export async function adminDeleteLeaderboardEntry(
  token: string | undefined,
  playerKey: unknown
): Promise<ServiceResult<AdminOverviewPayload>> {
  const admin = await requireAdmin(token);
  if (!admin) return { ok: false, status: 403, error: 'Nur für Administratoren.' };
  const key = String(playerKey ?? '').trim();
  if (!key) return { ok: false, status: 400, error: 'Ungültiger Spieler-Schlüssel.' };
  await deletePlayerStatsAsync(key);
  return getAdminOverview(token);
}

export async function adminDeleteMatchRecord(
  token: string | undefined,
  idRaw: unknown
): Promise<ServiceResult<AdminOverviewPayload>> {
  const admin = await requireAdmin(token);
  if (!admin) return { ok: false, status: 403, error: 'Nur für Administratoren.' };
  const id = Number(idRaw);
  if (!Number.isFinite(id)) return { ok: false, status: 400, error: 'Ungültige Match-ID.' };
  await deleteMatchHistoryAsync(id);
  return getAdminOverview(token);
}

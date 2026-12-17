export type Difficulty = 'leicht' | 'mittel' | 'schwer';
export type UmlautPolicy = 'erlaubt' | 'verboten' | 'erforderlich';
export type WordComplexity = 'einfach' | 'ausgewogen' | 'anspruchsvoll';
export type PromptOrder = 'zufaellig' | 'thematisch';
export type FailureRule = 'weiterspielen' | 'ausscheiden';

export type CategoryId =
  | 'tiere'
  | 'geografie'
  | 'essen'
  | 'alltag'
  | 'berufe'
  | 'kultur'
  | 'sport'
  | 'wissenschaft'
  | 'gaming'
  | 'marken'
  | 'reisen'
  | 'party'
  | 'schule'
  | 'wetter'
  | 'farben'
  | 'mensch'
  | 'buchstaben'
  | 'komposita'
  | 'ausreden'
  | 'ueberleben'
  | 'krimi'
  | 'fantasie'
  | 'zukunft'
  | 'duell'
  | 'geschichte'
  | 'mythologie'
  | 'technik'
  | 'gesundheit'
  | 'mode'
  | 'autos'
  | 'musik'
  | 'pflanzen'
  | 'hobbies'
  | 'psychologie'
  | 'eigene';

export const CATEGORY_LABELS: Record<CategoryId, string> = {
  tiere: 'Tiere & Natur',
  geografie: 'Orte & Länder',
  essen: 'Essen & Trinken',
  alltag: 'Alltag & Zuhause',
  berufe: 'Berufe & Technik',
  kultur: 'Musik, Film & Kunst',
  sport: 'Sport & Freizeit',
  wissenschaft: 'Wissen & Weltall',
  gaming: 'Gaming & Internet',
  marken: 'Marken & Shopping',
  reisen: 'Reisen & Verkehr',
  party: 'Feste & Party',
  schule: 'Schule & Büro',
  wetter: 'Wetter & Jahreszeiten',
  farben: 'Farben & Formen',
  mensch: 'Mensch & Familie',
  buchstaben: 'Buchstaben-Rätsel',
  komposita: 'Wort-Kombis',
  ausreden: 'Ausreden & Peinliches',
  ueberleben: 'Survival & Abenteuer',
  krimi: 'Krimi & Geheimnis',
  fantasie: 'Fantasie & Mythen',
  zukunft: 'Zukunft & Retro',
  duell: 'Wort-Challenges',
  geschichte: 'Geschichte & Epochen',
  mythologie: 'Mythologie & Götter',
  technik: 'Technik & Erfindungen',
  gesundheit: 'Medizin & Gesundheit',
  mode: 'Mode & Style',
  autos: 'Autos & Mobilität',
  musik: 'Musik & Bands',
  pflanzen: 'Pflanzen & Garten',
  hobbies: 'Hobbys & Handwerk',
  psychologie: 'Gefühle & Charakter',
  eigene: 'Eigene Aufgaben',
};

export const PLAYABLE_CATEGORIES: CategoryId[] = [
  'tiere',
  'geografie',
  'essen',
  'alltag',
  'berufe',
  'kultur',
  'sport',
  'wissenschaft',
  'gaming',
  'marken',
  'reisen',
  'party',
  'schule',
  'wetter',
  'farben',
  'mensch',
  'buchstaben',
  'komposita',
  'ausreden',
  'ueberleben',
  'krimi',
  'fantasie',
  'zukunft',
  'duell',
  'geschichte',
  'mythologie',
  'technik',
  'gesundheit',
  'mode',
  'autos',
  'musik',
  'pflanzen',
  'hobbies',
  'psychologie',
];

export const MIN_PLAYER_LIVES = 1;
export const MAX_PLAYER_LIVES = 10;

export type TeamId = 'A' | 'B';
export const TEAM_TIMEOUT_MS = 30_000;
export const MIN_TEAM_PLAYERS = 3;

export interface TeamState {
  id: TeamId;
  name: string;
  color: string;
  lives: number;
  maxLives: number;
  score: number;
  depthMeters: number;
  timeoutsRemaining: number;
  extraTurnsOwed: number;
  timePenaltyMs: number;
  doublePointsActive: boolean;
}

export interface RoomSettings {
  isPublic: boolean;
  maxPlayers: number;
  turnDurationSec: number;
  startingLives: number;
  turnsPerPrompt: number;
  roundDurationSec: number;
  totalRounds: number;
  difficulty: Difficulty;
  enabledCategories: CategoryId[];
  excludedCategories: CategoryId[];
  promptOrder: PromptOrder;
  minWordLength: number;
  maxWordLength: number;
  umlautPolicy: UmlautPolicy;
  wordComplexity: WordComplexity;
  requiredAnswersPerRound: number;
  failureRule: FailureRule;
  enableJokers: boolean;
  teamMode: boolean;
  targetDepthMeters: number;
  customWords: string[];
  customPrompts: string[];
}

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  isPublic: true,
  maxPlayers: 12,
  turnDurationSec: 8,
  startingLives: 3,
  turnsPerPrompt: 6,
  roundDurationSec: 8,
  totalRounds: 15,
  difficulty: 'mittel',
  enabledCategories: [...PLAYABLE_CATEGORIES],
  excludedCategories: [],
  promptOrder: 'zufaellig',
  minWordLength: 2,
  maxWordLength: 45,
  umlautPolicy: 'erlaubt',
  wordComplexity: 'ausgewogen',
  requiredAnswersPerRound: 1,
  failureRule: 'weiterspielen',
  enableJokers: true,
  teamMode: false,
  targetDepthMeters: 20000,
  customWords: [],
  customPrompts: [],
};

export type JokerType =
  | 'skip_pass'
  | 'hot_potato'
  | 'safe_round'
  | 'extra_life'
  | 'double_turn'
  | 'extra_time'
  | 'time_pressure'
  | 'double_points'
  | 'swap_prompt'
  | 'reverse_order'
  | 'point_steal';

export interface JokerDefinition {
  type: JokerType;
  label: string;
  shortHint: string;
  description: string;
  requiresOwnTurn: boolean;
  requiresTarget: boolean;
  accent:
    | 'cyan'
    | 'emerald'
    | 'rose'
    | 'amber'
    | 'violet'
    | 'sky'
    | 'orange'
    | 'fuchsia'
    | 'indigo'
    | 'teal';
}

export const MAX_JOKERS_PER_PLAYER = 3;
export const TIME_PRESSURE_PENALTY_MS = 3000;
export const MIN_TURN_AFTER_PENALTY_MS = 2500;
export const POINT_STEAL_POINTS = 30;

export const JOKER_CATALOG: Record<JokerType, JokerDefinition> = {
  skip_pass: {
    type: 'skip_pass',
    label: 'Weitergeben',
    shortHint: 'Zug abgeben',
    description: 'Gibt deinen Zug ohne Lebensverlust an die nächste Person weiter.',
    requiresOwnTurn: true,
    requiresTarget: false,
    accent: 'cyan',
  },
  hot_potato: {
    type: 'hot_potato',
    label: 'Heiße Kartoffel',
    shortHint: 'Zug zuwerfen',
    description: 'Wirft deinen Zug ohne Lebensverlust gezielt an eine Person deiner Wahl.',
    requiresOwnTurn: true,
    requiresTarget: true,
    accent: 'orange',
  },
  safe_round: {
    type: 'safe_round',
    label: 'Runde sicher',
    shortHint: 'Frage aussetzen',
    description: 'Schützt dich für diese gesamte Frage – du bist hier komplett raus.',
    requiresOwnTurn: false,
    requiresTarget: false,
    accent: 'emerald',
  },
  extra_life: {
    type: 'extra_life',
    label: '+1 Leben',
    shortHint: 'Sofort heilen',
    description: `Schenkt dir sofort ein zusätzliches Herz (bis max. ${MAX_PLAYER_LIVES} Leben).`,
    requiresOwnTurn: false,
    requiresTarget: false,
    accent: 'rose',
  },
  double_turn: {
    type: 'double_turn',
    label: 'Doppelzug',
    shortHint: '2× antworten',
    description: 'Wähle eine Person: Sie muss zweimal hintereinander antworten.',
    requiresOwnTurn: false,
    requiresTarget: true,
    accent: 'violet',
  },
  extra_time: {
    type: 'extra_time',
    label: '+5 Sek.',
    shortHint: 'Mehr Zeit',
    description: 'Verlängert deinen laufenden Timer sofort um 5 Sekunden.',
    requiresOwnTurn: true,
    requiresTarget: false,
    accent: 'sky',
  },
  time_pressure: {
    type: 'time_pressure',
    label: 'Zeitdruck',
    shortHint: '−3 Sek. für Ziel',
    description: 'Zieht einer Person 3 Sekunden ab (sofort oder im nächsten Zug, min. 2,5 s).',
    requiresOwnTurn: false,
    requiresTarget: true,
    accent: 'fuchsia',
  },
  double_points: {
    type: 'double_points',
    label: '2× Tiefe',
    shortHint: 'Doppelte Meter',
    description: 'Dein nächstes gültiges Wort bringt doppelte Punkte und Meter.',
    requiresOwnTurn: false,
    requiresTarget: false,
    accent: 'amber',
  },
  swap_prompt: {
    type: 'swap_prompt',
    label: 'Neue Frage',
    shortHint: 'Aufgabe tauschen',
    description: 'Tauscht die aktuelle Frage gegen eine neue und startet deinen Timer frisch.',
    requiresOwnTurn: true,
    requiresTarget: false,
    accent: 'indigo',
  },
  reverse_order: {
    type: 'reverse_order',
    label: 'Richtungswechsel',
    shortHint: 'Reihenfolge drehen',
    description: 'Kehrt die Spielreihenfolge sofort um (ab 3 aktiven Spielern).',
    requiresOwnTurn: false,
    requiresTarget: false,
    accent: 'teal',
  },
  point_steal: {
    type: 'point_steal',
    label: 'Tiefenraub',
    shortHint: '300 m klauen',
    description: 'Klaut einer Person bis zu 300 m Tiefe und schreibt sie dir sofort gut.',
    requiresOwnTurn: false,
    requiresTarget: true,
    accent: 'amber',
  },
};

export interface PlayerJoker {
  id: string;
  type: JokerType;
  acquiredAt: number;
}

export interface TypingPreviewState {
  playerId: string;
  playerName?: string;
  text: string;
  turnNumber: number;
  updatedAt: number;
}

export type MatchWinReason =
  | 'depth_reached'
  | 'last_standing'
  | 'rounds_finished'
  | 'ended_by_host';

export type RarityTier =
  | 'krillion'
  | 'tiefsee'
  | 'schwarm'
  | 'plankton'
  | 'doppeltreffer'
  | 'ungueltig';

export const RARITY_LABELS: Record<RarityTier, string> = {
  krillion: 'Krillion',
  tiefsee: 'Tiefsee',
  schwarm: 'Schwarm',
  plankton: 'Plankton',
  doppeltreffer: 'Geteilt',
  ungueltig: 'Ungültig',
};

export interface WordValidationResult {
  accepted: boolean;
  word: string;
  normalizedWord: string;
  autoCorrectedFrom?: string;
  rarityTier: RarityTier;
  points: number;
  depthMeters: number;
  reason: string;
  suggestion?: string;
  isCompound?: boolean;
  compoundParts?: string[];
  isCustomWord?: boolean;
  uncertainNotice?: string;
}

export type PlayerRoundStatus = 'wartend' | 'aktiv' | 'fertig' | 'ausgeschieden';

export const PLAYER_COLORS = [
  '#00F5D4', // Neon Cyan/Teal
  '#FF2A85', // Neon Magenta
  '#FFB703', // Neon Amber
  '#38BDF8', // Electric Sky
  '#A78BFA', // Neon Violet
  '#34D399', // Neon Emerald
  '#FB7185', // Coral Pink
  '#60A5FA', // Cobalt Blue
  '#FACC15', // Electric Yellow
  '#E879F9', // Orchid
  '#4ADE80', // Lime
  '#F97316', // Bright Orange
] as const;

export const BASE_AVATAR_IDS = [
  'fish',
  'real_fish',
  'seal',
  'shell',
  'turtle',
  'anchor',
  'compass',
  'waves',
  'sparkles',
  'flame',
  'ghost',
  'cat',
  'bird',
  'bug',
  'sailboat',
  'paw_print',
  'rabbit',
  'leaf',
] as const;

export const UNLOCKABLE_AVATAR_IDS = [
  'orca_crown',
  'narwhal_star',
  'kraken_king',
  'manta_ray',
  'crown',
  'gem',
  'ship',
  'moon',
  'snowflake',
  'rocket',
  'swords',
  'skull',
] as const;

export const AVATAR_IDS = [...BASE_AVATAR_IDS, ...UNLOCKABLE_AVATAR_IDS] as const;

export type AvatarId = (typeof AVATAR_IDS)[number];

export type PetId =
  | 'pet_baby_seal'
  | 'pet_sea_otter'
  | 'pet_dumbo_octopus'
  | 'pet_golden_axolotl'
  | 'pet_penguin_chick'
  | 'pet_pufferfish'
  | 'pet_seahorse'
  | 'pet_moon_jelly';

export type AvatarAnimationId =
  | 'glow_pulse'
  | 'gold_shimmer'
  | 'aurora_ring'
  | 'bubble_bob'
  | 'coral_pulse'
  | 'radar_sweep'
  | 'ice_shimmer'
  | 'frost_orbit'
  | 'supernova_halo';

export type AvatarFrameId =
  | 'frame_gold'
  | 'frame_prism'
  | 'frame_coral'
  | 'frame_emerald'
  | 'frame_frost'
  | 'frame_abyss'
  | 'frame_imperial';

export type RewardKind = 'icon' | 'pet' | 'animation' | 'frame';
export type RewardRarity = 'selten' | 'episch' | 'legendaer';
export type RewardSource = 'scratch' | 'wheel' | 'battle_pass' | 'any';

export interface RewardDefinition {
  id: string;
  kind: RewardKind;
  value: string;
  label: string;
  description: string;
  rarity: RewardRarity;
  source?: RewardSource;
  battlePassTier?: number;
}

export type AchievementId =
  | 'first_match'
  | 'games_10'
  | 'games_25'
  | 'first_win'
  | 'five_wins'
  | 'wins_15'
  | 'words_25'
  | 'words_100'
  | 'words_300'
  | 'krillion_hit'
  | 'krillion_5'
  | 'streak_5'
  | 'streak_10'
  | 'depth_10k'
  | 'clutch_save'
  | 'team_win'
  | 'team_wins_5'
  | 'first_friend'
  | 'friends_3'
  | 'joker_5'
  | 'wheel_spins_7'
  | 'quests_10';

export interface AchievementDefinition {
  id: AchievementId;
  title: string;
  description: string;
  target: number;
  statKey:
    | 'gamesPlayed'
    | 'gamesWon'
    | 'correctWords'
    | 'krillionHits'
    | 'bestStreak'
    | 'bestDepthMeters'
    | 'clutchSaves'
    | 'teamWins'
    | 'friendsCount'
    | 'jokersUsed'
    | 'wheelSpins'
    | 'questsCompleted';
}

export interface ScratchTicket {
  id: string;
  reason: string;
  createdAt: number;
  scratched: boolean;
  rewardId?: string;
  bonusStar?: boolean;
  scratchedAt?: number;
}

export interface AccountStats {
  gamesPlayed: number;
  gamesWon: number;
  correctWords: number;
  krillionHits: number;
  bestStreak: number;
  bestDepthMeters: number;
  jokersUsed: number;
  teamWins: number;
  clutchSaves: number;
  friendsCount: number;
  wheelSpins: number;
  questsCompleted: number;
  ticketsScratched: number;
}

export type QuestFrequency = 'daily' | 'weekly';

export type QuestMetric =
  | 'games_played'
  | 'games_won'
  | 'correct_words'
  | 'krillion_hits'
  | 'jokers_used'
  | 'team_wins'
  | 'depth_5k'
  | 'wheel_spins'
  | 'tickets_scratched';

export interface QuestDefinition {
  key: string;
  frequency: QuestFrequency;
  title: string;
  description: string;
  metric: QuestMetric;
  target: number;
  xpReward: number;
  ticketReward: number;
}

export interface PlayerQuestState {
  id: string;
  key: string;
  periodKey: string;
  frequency: QuestFrequency;
  title: string;
  description: string;
  metric: QuestMetric;
  target: number;
  progress: number;
  xpReward: number;
  ticketReward: number;
  claimed: boolean;
  claimedAt?: number;
}

export type WheelWedgeKind = 'xp' | 'tickets' | 'ticket_xp' | 'star_xp' | 'special';

export interface WheelWedgeDefinition {
  id: string;
  kind: WheelWedgeKind;
  label: string;
  shortLabel: string;
  weight: number;
  color: string;
  accent: string;
  xp?: number;
  tickets?: number;
  bonusStars?: number;
}

export interface WheelSpinResult {
  wedgeIndex: number;
  wedge: WheelWedgeDefinition;
  reward?: RewardDefinition | null;
  xpGained: number;
  ticketsGained: number;
  bonusStarsGained: number;
  streakBonusTicket: boolean;
  wheelStreak: number;
  account: AccountPublic;
}

export interface BattlePassTierDefinition {
  tier: number;
  rewardId?: string;
  tickets?: number;
  label: string;
  highlight?: boolean;
}

export interface PracticePromptPublic {
  id: string;
  category: CategoryId;
  categoryLabel: string;
  difficulty: Difficulty;
  promptText: string;
  constraintHint: string;
  commonExamples: string[];
  rareExamples: string[];
}

export interface AccountPublic {
  id: string;
  username: string;
  displayName: string;
  color: string;
  avatar: AvatarId;
  customAvatarUrl?: string;
  hasCustomAvatar: boolean;
  useCustomAvatar: boolean;
  equippedPet?: PetId;
  avatarAnimation?: AvatarAnimationId;
  avatarFrame?: AvatarFrameId;
  unlockedRewards: string[];
  achievements: AchievementId[];
  scratchTickets: ScratchTicket[];
  bonusStars: number;
  xp: number;
  level: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
  showLevelInGame: boolean;
  lastWheelSpinDay?: string;
  wheelStreak: number;
  canSpinWheelToday: boolean;
  quests: PlayerQuestState[];
  battlePassSeasonId: string;
  claimedBattlePassTiers: number[];
  stats: AccountStats;
  createdAt: number;
}

export interface H2HRecord {
  wins: number;
  losses: number;
  matches: number;
  updatedAt: number;
}

export interface UserMiniProfile {
  id: string;
  username: string;
  displayName: string;
  color: string;
  avatar: AvatarId;
  customAvatarUrl?: string;
  equippedPet?: PetId;
  avatarAnimation?: AvatarAnimationId;
  avatarFrame?: AvatarFrameId;
  level?: number;
}

export interface FriendSummary extends UserMiniProfile {
  since: number;
  h2h: H2HRecord;
}

export interface FriendRequestRecord {
  id: string;
  from: UserMiniProfile;
  to: UserMiniProfile;
  createdAt: number;
}

export type RoomInviteKind = 'lobby' | 'duel_1v1';

export interface RoomInviteRecord {
  id: string;
  roomCode: string;
  kind: RoomInviteKind;
  from: UserMiniProfile;
  toUserId: string;
  createdAt: number;
  expiresAt: number;
}

export interface SocialSnapshot {
  friends: FriendSummary[];
  incomingRequests: FriendRequestRecord[];
  outgoingRequests: FriendRequestRecord[];
  incomingInvites: RoomInviteRecord[];
}

export interface PlayerInfo {
  id: string;
  name: string;
  color: string;
  avatar?: AvatarId;
  accountId?: string;
  customAvatarUrl?: string;
  equippedPet?: PetId;
  avatarAnimation?: AvatarAnimationId;
  avatarFrame?: AvatarFrameId;
  level?: number;
  team?: TeamId;
  isHost: boolean;
  connected: boolean;
  isReady: boolean;
  lives: number;
  maxLives: number;
  eliminated: boolean;
  score: number;
  depthMeters: number;
  streak: number;
  roundStatus: PlayerRoundStatus;
  acceptedCountThisRound: number;
  wrongAttemptsThisRound: number;
  correctWordsTotal: number;
  krillionCount: number;
  lastWord?: {
    word: string;
    points: number;
    tier: RarityTier;
  };
  bestSingleWord?: {
    word: string;
    points: number;
    tier: RarityTier;
  };
  jokerCount: number;
  isSafeThisRound: boolean;
  extraTurnsOwed: number;
  doublePointsActive: boolean;
  timePenaltyMs?: number;
  bestStreak?: number;
  jokersUsedCount?: number;
  closestSaveMs?: number;
}

export interface RoundPromptPublic {
  id: string;
  roundNumber: number;
  totalRounds: number;
  category: CategoryId;
  categoryLabel: string;
  promptText: string;
  constraintHint: string;
  difficulty: Difficulty;
}

export interface RevealedAnswer {
  word: string;
  points: number;
  depthMeters: number;
  tier: RarityTier;
  duplicateWith: string[];
  reason: string;
}

export interface RoundSubmissionReveal {
  playerId: string;
  playerName: string;
  playerColor: string;
  answers: RevealedAnswer[];
  roundPoints: number;
  roundDepth: number;
  eliminated: boolean;
}

export interface RoundSummaryPayload {
  roundNumber: number;
  totalRounds: number;
  promptText: string;
  commonExamples: string[];
  rareExamples: string[];
  reveals: RoundSubmissionReveal[];
  nextRoundStartsAt?: number;
}

export interface TurnWordEntry {
  word: string;
  playerId: string;
  playerName: string;
  playerColor: string;
  points: number;
  tier: RarityTier;
}

export interface TurnEventNotice {
  id: number;
  type:
    | 'accepted'
    | 'life_lost'
    | 'eliminated'
    | 'new_prompt'
    | 'joker_used'
    | 'joker_earned'
    | 'team_timeout';
  playerId: string;
  playerName: string;
  word?: string;
  points?: number;
  tier?: RarityTier;
  autoCorrectedFrom?: string;
  wasDoubled?: boolean;
  jokerType?: JokerType;
  targetPlayerId?: string;
  targetPlayerName?: string;
  stolenMeters?: number;
  message?: string;
}

export type RoomPhase =
  | 'LOBBY'
  | 'COUNTDOWN'
  | 'PLAYING'
  | 'PAUSED'
  | 'ROUND_SUMMARY'
  | 'GAME_OVER';

export type RoundStage = 'NORMAL' | 'FINAL_CHECK';

export interface MyRoundSubmission {
  word: string;
  points: number;
  depthMeters: number;
  tier: RarityTier;
  reason: string;
}

export interface RoomStatePayload {
  code: string;
  phase: RoomPhase;
  roundStage: RoundStage;
  finalCheckPendingIds: string[];
  settings: RoomSettings;
  players: PlayerInfo[];
  myPlayerId: string;
  activePlayerId: string | null;
  turnNumber: number;
  turnsOnCurrentPrompt: number;
  currentRound: number;
  countdownEndsAt?: number;
  roundEndsAt?: number;
  turnEndsAt?: number;
  turnDurationMs?: number;
  pausedRemainingMs?: number;
  currentPrompt?: RoundPromptPublic;
  usedWordsInRound: TurnWordEntry[];
  lastTurnEvent?: TurnEventNotice;
  typingPreview?: TypingPreviewState;
  myAcceptedAnswers: MyRoundSubmission[];
  myJokers: PlayerJoker[];
  lastRoundSummary?: RoundSummaryPayload;
  teams?: Record<TeamId, TeamState>;
  activeTeam?: TeamId | null;
  teamTimeoutEndsAt?: number;
  teamTimeoutByTeam?: TeamId;
  winningTeam?: TeamId;
  gameWinner?: PlayerInfo;
  winReason?: MatchWinReason;
  serverTime: number;
  stateVersion?: number;
}

export interface PublicRoomListing {
  code: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  phase: RoomPhase;
  difficulty: Difficulty;
  roundDurationSec: number;
  totalRounds: number;
}

export interface PlayerStatsRecord {
  playerKey: string;
  playerName: string;
  gamesPlayed: number;
  gamesWon: number;
  totalScore: number;
  totalDepthMeters: number;
  bestMatchScore: number;
  bestSingleWord: string;
  bestSingleWordPoints: number;
  correctWords: number;
  wrongAttempts: number;
  krillionHits: number;
  updatedAt: string;
}

export interface MatchHistoryRecord {
  id: number;
  roomCode: string;
  winnerName: string;
  winnerScore: number;
  winnerDepth: number;
  playerCount: number;
  totalRounds: number;
  difficulty: Difficulty;
  finishedAt: string;
}

export interface SavedPresetRecord {
  id: number;
  name: string;
  settings: RoomSettings;
  createdAt: string;
}

export type ClientToServerMessage =
  | {
      type: 'create_room';
      playerName: string;
      playerToken: string;
      settings?: Partial<RoomSettings>;
      color?: string;
      avatar?: string;
      authToken?: string;
    }
  | {
      type: 'join_room';
      roomCode: string;
      playerName: string;
      playerToken: string;
      color?: string;
      avatar?: string;
      authToken?: string;
    }
  | { type: 'leave_room' }
  | { type: 'update_name'; name: string }
  | { type: 'update_profile'; name?: string; color?: string; avatar?: string; authToken?: string }
  | { type: 'toggle_ready' }
  | { type: 'set_team'; team: TeamId; targetPlayerId?: string }
  | { type: 'team_timeout' }
  | { type: 'update_settings'; settings: Partial<RoomSettings> }
  | { type: 'start_game' }
  | { type: 'pause_game' }
  | { type: 'resume_game' }
  | { type: 'end_round_early' }
  | { type: 'end_game' }
  | { type: 'restart_lobby' }
  | { type: 'kick_player'; targetPlayerId: string }
  | { type: 'submit_word'; word: string }
  | { type: 'typing_preview'; text: string }
  | { type: 'use_joker'; jokerId: string; targetPlayerId?: string }
  | { type: 'sync_state' }
  | { type: 'ping'; ts: number };

export type ServerToClientMessage =
  | { type: 'room_state'; state: RoomStatePayload }
  | { type: 'typing_preview'; preview: TypingPreviewState }
  | { type: 'word_feedback'; result: WordValidationResult }
  | { type: 'player_event'; message: string; kind: 'info' | 'success' | 'warning' | 'error' }
  | { type: 'error'; message: string }
  | { type: 'kicked'; reason: string }
  | { type: 'room_expired'; code: string; reason: string }
  | { type: 'pong'; ts: number; serverTime: number };

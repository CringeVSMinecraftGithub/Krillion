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
];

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
  customWords: [],
  customPrompts: [],
};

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

export interface PlayerInfo {
  id: string;
  name: string;
  color: string;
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
  type: 'accepted' | 'life_lost' | 'eliminated' | 'new_prompt';
  playerId: string;
  playerName: string;
  word?: string;
  points?: number;
  tier?: RarityTier;
  autoCorrectedFrom?: string;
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
  pausedRemainingMs?: number;
  currentPrompt?: RoundPromptPublic;
  usedWordsInRound: TurnWordEntry[];
  lastTurnEvent?: TurnEventNotice;
  myAcceptedAnswers: MyRoundSubmission[];
  lastRoundSummary?: RoundSummaryPayload;
  gameWinner?: PlayerInfo;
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
  | { type: 'create_room'; playerName: string; playerToken: string; settings?: Partial<RoomSettings> }
  | { type: 'join_room'; roomCode: string; playerName: string; playerToken: string }
  | { type: 'leave_room' }
  | { type: 'update_name'; name: string }
  | { type: 'toggle_ready' }
  | { type: 'update_settings'; settings: Partial<RoomSettings> }
  | { type: 'start_game' }
  | { type: 'pause_game' }
  | { type: 'resume_game' }
  | { type: 'end_round_early' }
  | { type: 'end_game' }
  | { type: 'restart_lobby' }
  | { type: 'kick_player'; targetPlayerId: string }
  | { type: 'submit_word'; word: string }
  | { type: 'sync_state' }
  | { type: 'ping'; ts: number };

export type ServerToClientMessage =
  | { type: 'room_state'; state: RoomStatePayload }
  | { type: 'word_feedback'; result: WordValidationResult }
  | { type: 'player_event'; message: string; kind: 'info' | 'success' | 'warning' | 'error' }
  | { type: 'error'; message: string }
  | { type: 'kicked'; reason: string }
  | { type: 'room_expired'; code: string; reason: string }
  | { type: 'pong'; ts: number; serverTime: number };

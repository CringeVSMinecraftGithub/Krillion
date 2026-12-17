import {
  getCategoryPromptCounts,
  getPracticePrompt,
  getPromptById,
  validateWordForPrompt,
} from '../server/promptBank.ts';
import { RATE_LIMIT_ERROR_MESSAGE, checkRateLimit, getClientIp } from '../server/rateLimit.ts';
import {
  DEFAULT_ROOM_SETTINGS,
  PLAYABLE_CATEGORIES,
  type CategoryId,
  type Difficulty,
} from '../src/shared/types.ts';
import {
  applyCors,
  getQueryParam,
  handleApiError,
  readJsonBody,
  sendJson,
  type VercelReq,
  type VercelRes,
} from './_http.ts';

const VALID_CATEGORIES = new Set<string>(PLAYABLE_CATEGORIES);
const VALID_DIFFICULTIES = new Set<Difficulty>(['leicht', 'mittel', 'schwer']);
const PROMPT_ID_RE = /^[a-zA-Z0-9_-]{2,80}$/;

/**
 * Isolated solo practice endpoint.
 * Intentionally never reads Authorization tokens, never imports accountService,
 * and never writes XP, quests, achievements, tickets, or leaderboard stats.
 */
export default async function handler(req: VercelReq, res: VercelRes) {
  if (applyCors(req, res)) return;

  try {
    const ip = getClientIp(req);

    if (req.method === 'GET') {
      if (!checkRateLimit(`practice:get:${ip}`, 60, 60_000)) {
        sendJson(res, 429, { error: RATE_LIMIT_ERROR_MESSAGE });
        return;
      }

      if (getQueryParam(req, 'meta') === '1') {
        sendJson(res, 200, { counts: getCategoryPromptCounts() });
        return;
      }

      const rawCategory = getQueryParam(req, 'category').trim();
      const category: CategoryId | undefined = VALID_CATEGORIES.has(rawCategory)
        ? (rawCategory as CategoryId)
        : undefined;

      const rawDiff = getQueryParam(req, 'difficulty').trim() as Difficulty;
      const difficulty: Difficulty | undefined = VALID_DIFFICULTIES.has(rawDiff)
        ? rawDiff
        : undefined;

      const rawExclude = getQueryParam(req, 'exclude').trim();
      const excludeIds = rawExclude
        ? rawExclude
            .split(',')
            .map((s) => s.trim())
            .filter((s) => PROMPT_ID_RE.test(s))
            .slice(0, 40)
        : [];

      const prompt = getPracticePrompt({ category, difficulty, excludeIds });
      if (!prompt) {
        sendJson(res, 404, { error: 'Keine passende Übungsfrage gefunden.' });
        return;
      }
      sendJson(res, 200, { prompt });
      return;
    }

    if (req.method === 'POST') {
      if (!checkRateLimit(`practice:post:${ip}`, 50, 60_000)) {
        sendJson(res, 429, { error: RATE_LIMIT_ERROR_MESSAGE });
        return;
      }

      const body = await readJsonBody(req);
      const promptId = typeof body.promptId === 'string' ? body.promptId.trim() : '';
      const rawWord = typeof body.word === 'string' ? body.word : '';
      const rawDiff = typeof body.difficulty === 'string' ? (body.difficulty.trim() as Difficulty) : 'mittel';

      if (!PROMPT_ID_RE.test(promptId)) {
        sendJson(res, 400, { error: 'Ungültige Frage.' });
        return;
      }
      if (!rawWord.trim() || rawWord.length > 60) {
        sendJson(res, 400, { error: 'Bitte gib ein Wort zwischen 1 und 60 Zeichen ein.' });
        return;
      }

      const prompt = getPromptById(promptId);
      if (!prompt || prompt.category === 'eigene') {
        sendJson(res, 404, { error: 'Übungsfrage nicht gefunden.' });
        return;
      }

      const difficulty: Difficulty = VALID_DIFFICULTIES.has(rawDiff) ? rawDiff : prompt.difficulty;
      const result = await validateWordForPrompt(rawWord, prompt, {
        ...DEFAULT_ROOM_SETTINGS,
        difficulty,
      });

      sendJson(res, 200, { result });
      return;
    }

    sendJson(res, 405, { error: 'Methode nicht erlaubt.' });
  } catch (err) {
    handleApiError(res, err);
  }
}

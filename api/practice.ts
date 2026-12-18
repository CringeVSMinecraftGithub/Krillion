import {
  getCategoryLabel,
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
  type PracticePromptPublic,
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

const PLAYABLE_SET = new Set<string>(PLAYABLE_CATEGORIES);
const DIFF_SET = new Set<string>(['leicht', 'mittel', 'schwer']);

export default async function handler(req: VercelReq, res: VercelRes) {
  if (applyCors(req, res)) return;

  try {
    if (req.method === 'GET') {
      const catRaw = getQueryParam(req, 'category').trim();
      const diffRaw = getQueryParam(req, 'difficulty').trim();
      const excludeId = getQueryParam(req, 'excludeId').trim();

      const category: CategoryId | 'alle' = PLAYABLE_SET.has(catRaw) ? (catRaw as CategoryId) : 'alle';
      const difficulty: Difficulty | 'alle' = DIFF_SET.has(diffRaw) ? (diffRaw as Difficulty) : 'alle';

      const chosen = getPracticePrompt({ category, difficulty, excludeId });
      const prompt: PracticePromptPublic = {
        id: chosen.id,
        category: chosen.category,
        categoryLabel: getCategoryLabel(chosen.category),
        difficulty: chosen.difficulty,
        promptText: chosen.promptText,
        constraintHint: chosen.constraintHint,
        commonExamples: chosen.commonExamples.slice(0, 4),
        rareExamples: chosen.rareExamples.slice(0, 4),
      };
      sendJson(res, 200, { ok: true, prompt, counts: getCategoryPromptCounts() });
      return;
    }

    if (req.method === 'POST') {
      const ip = getClientIp(req);
      if (!checkRateLimit(`practice:${ip}`, 90, 60_000)) {
        sendJson(res, 429, { ok: false, error: RATE_LIMIT_ERROR_MESSAGE });
        return;
      }
      const body = await readJsonBody(req);
      const promptId = String(body.promptId || '').trim();
      const word = String(body.word || '').trim();
      const prompt = getPromptById(promptId);
      if (!prompt) {
        sendJson(res, 404, { ok: false, error: 'Frage nicht gefunden.' });
        return;
      }
      const result = await validateWordForPrompt(word, prompt, {
        ...DEFAULT_ROOM_SETTINGS,
        difficulty: prompt.difficulty,
        enableJokers: false,
      });
      sendJson(res, 200, { ok: true, result });
      return;
    }

    sendJson(res, 405, { ok: false, error: 'Methode nicht erlaubt.' });
  } catch (err) {
    handleApiError(res, err);
  }
}

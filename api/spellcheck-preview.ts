import { germanDict } from '../server/germanDictionary.ts';
import { warmupPromptVocabulary } from '../server/promptBank.ts';
import { RATE_LIMIT_ERROR_MESSAGE, checkRateLimit, getClientIp } from '../server/rateLimit.ts';
import { applyCors, handleApiError, readJsonBody, sendJson, type VercelReq, type VercelRes } from './_http.ts';

export default async function handler(req: VercelReq, res: VercelRes) {
  if (applyCors(req, res)) return;
  try {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'Methode nicht erlaubt.' });
      return;
    }
    const ip = getClientIp(req);
    if (!checkRateLimit(`spellcheck:${ip}`, 40, 60_000)) {
      sendJson(res, 429, { error: RATE_LIMIT_ERROR_MESSAGE });
      return;
    }
    const body = await readJsonBody(req);
    const word = String(body.word ?? '').trim();
    const customWords = Array.isArray(body.customWords)
      ? body.customWords.map((w: unknown) => String(w))
      : [];
    warmupPromptVocabulary();
    const analysis = germanDict.analyzeWord(word, customWords);
    sendJson(res, 200, { analysis });
  } catch (err) {
    handleApiError(res, err);
  }
}

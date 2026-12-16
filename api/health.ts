import { ALL_PROMPTS_COUNT } from '../server/promptBank.ts';
import { getStorageModeLabel } from '../server/storage.ts';
import { applyCors, handleApiError, sendJson, type VercelReq, type VercelRes } from './_http.ts';

export default function handler(req: VercelReq, res: VercelRes) {
  if (applyCors(req, res)) return;
  try {
    sendJson(res, 200, {
      ok: true,
      mode: 'http-serverless',
      storage: getStorageModeLabel(),
      promptsCount: ALL_PROMPTS_COUNT,
      aiSemanticEnabled: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
      ),
    });
  } catch (err) {
    handleApiError(res, err);
  }
}

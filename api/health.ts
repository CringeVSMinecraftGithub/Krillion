import { ALL_PROMPTS_COUNT } from '../server/promptBank.ts';
import { getStorageModeLabel } from '../server/storage.ts';
import { sendJson, type VercelReq, type VercelRes } from './_http.ts';

export default function handler(_req: VercelReq, res: VercelRes) {
  sendJson(res, 200, {
    ok: true,
    mode: 'http-serverless',
    storage: getStorageModeLabel(),
    promptsCount: ALL_PROMPTS_COUNT,
    aiSemanticEnabled: Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    ),
  });
}

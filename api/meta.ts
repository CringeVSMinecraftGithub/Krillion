import { listPublicStoredRooms } from '../server/gameCore.ts';
import { germanDict } from '../server/germanDictionary.ts';
import { ALL_PROMPTS_COUNT, warmupPromptVocabulary } from '../server/promptBank.ts';
import { RATE_LIMIT_ERROR_MESSAGE, checkRateLimit, getClientIp } from '../server/rateLimit.ts';
import {
  getLeaderboardAsync,
  getPlayerStatsAsync,
  getRecentMatchesAsync,
  getStorageModeLabel,
} from '../server/storage.ts';
import {
  applyCors,
  getQueryParam,
  handleApiError,
  readJsonBody,
  sendJson,
  type VercelReq,
  type VercelRes,
} from './_http.ts';

function resolveRoute(req: VercelReq): string {
  const explicit = getQueryParam(req, 'route').trim().toLowerCase();
  if (explicit) return explicit;
  const pathname = new URL(req.url || '/', 'http://localhost').pathname.toLowerCase();
  if (pathname === '/api/health') return 'health';
  if (pathname === '/api/rooms') return 'rooms';
  if (pathname === '/api/leaderboard') return 'leaderboard';
  if (pathname.startsWith('/api/stats/')) return 'stats';
  if (pathname === '/api/spellcheck-preview') return 'spellcheck';
  return '';
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (applyCors(req, res)) return;
  try {
    const route = resolveRoute(req);

    if (route === 'health') {
      sendJson(res, 200, {
        ok: true,
        mode: 'http-serverless',
        storage: getStorageModeLabel(),
        promptsCount: ALL_PROMPTS_COUNT,
        aiSemanticEnabled: Boolean(
          process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
        ),
      });
      return;
    }

    if (route === 'rooms') {
      const rooms = await listPublicStoredRooms();
      sendJson(res, 200, { rooms });
      return;
    }

    if (route === 'leaderboard') {
      const [players, recentMatches] = await Promise.all([
        getLeaderboardAsync(25),
        getRecentMatchesAsync(15),
      ]);
      sendJson(res, 200, { players, recentMatches });
      return;
    }

    if (route === 'stats') {
      let key = getQueryParam(req, 'playerKey').trim();
      if (!key) {
        const pathname = new URL(req.url || '/', 'http://localhost').pathname;
        if (pathname.startsWith('/api/stats/')) {
          try {
            key = decodeURIComponent(pathname.slice('/api/stats/'.length)).trim();
          } catch {
            key = pathname.slice('/api/stats/'.length).trim();
          }
        }
      }
      if (!key) {
        sendJson(res, 400, { error: 'Ungültiger Spieler-Schlüssel.' });
        return;
      }
      const stats = await getPlayerStatsAsync(key);
      sendJson(res, 200, { stats });
      return;
    }

    if (route === 'spellcheck') {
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
      return;
    }

    sendJson(res, 404, { error: 'Endpunkt nicht gefunden.' });
  } catch (err) {
    handleApiError(res, err);
  }
}

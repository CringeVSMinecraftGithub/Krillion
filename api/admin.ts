import {
  adminAddBlockedWord,
  adminClearRecordWord,
  adminDeleteAccount,
  adminDeleteLeaderboardEntry,
  adminDeleteMatchRecord,
  adminGrantRewards,
  adminRemoveAvatar,
  adminRemoveBlockedWord,
  adminSetAdmin,
  adminSetBanned,
  getAdminOverview,
} from '../server/accountService.ts';
import {
  applyAuthCors,
  getSessionToken,
  handleApiError,
  isCsrfSafe,
  readJsonBody,
  sendJson,
  type VercelReq,
  type VercelRes,
} from './_http.ts';

export default async function handler(req: VercelReq, res: VercelRes) {
  if (applyAuthCors(req, res)) return;

  try {
    const token = getSessionToken(req);
    if (!token) {
      sendJson(res, 401, { ok: false, error: 'Nicht angemeldet.' });
      return;
    }

    if (req.method === 'GET') {
      const result = await getAdminOverview(token);
      if (!result.ok || !result.data) {
        sendJson(res, result.status ?? 403, { ok: false, error: result.error });
        return;
      }
      sendJson(res, 200, { ok: true, overview: result.data });
      return;
    }

    if (req.method === 'POST') {
      if (!isCsrfSafe(req)) {
        sendJson(res, 403, { ok: false, error: 'Anfrage aus Sicherheitsgründen blockiert.' });
        return;
      }
      const body = await readJsonBody(req);
      const action = String(body.action || '').trim();

      let result;
      switch (action) {
        case 'set_banned':
          result = await adminSetBanned(token, body.targetUserId, Boolean(body.banned));
          break;
        case 'set_admin':
          result = await adminSetAdmin(token, body.targetUserId, Boolean(body.isAdmin));
          break;
        case 'grant_rewards':
          result = await adminGrantRewards(
            token,
            body.targetUserId,
            Number(body.tickets || 0),
            Number(body.xp || 0)
          );
          break;
        case 'remove_avatar':
          result = await adminRemoveAvatar(token, body.targetUserId);
          break;
        case 'delete_account':
          result = await adminDeleteAccount(token, body.targetUserId);
          break;
        case 'add_blocked_word':
          result = await adminAddBlockedWord(token, body.word);
          break;
        case 'remove_blocked_word':
          result = await adminRemoveBlockedWord(token, body.key ?? body.word);
          break;
        case 'clear_record_word':
          result = await adminClearRecordWord(token, body.playerKey);
          break;
        case 'delete_leaderboard_entry':
          result = await adminDeleteLeaderboardEntry(token, body.playerKey);
          break;
        case 'delete_match_record':
          result = await adminDeleteMatchRecord(token, body.id);
          break;
        default:
          sendJson(res, 400, { ok: false, error: 'Unbekannte Admin-Aktion.' });
          return;
      }

      if (!result.ok || !result.data) {
        sendJson(res, result.status ?? 400, { ok: false, error: result.error });
        return;
      }
      sendJson(res, 200, { ok: true, overview: result.data });
      return;
    }

    sendJson(res, 405, { ok: false, error: 'Methode nicht erlaubt.' });
  } catch (err) {
    handleApiError(res, err);
  }
}

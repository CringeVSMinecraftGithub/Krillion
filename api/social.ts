import {
  cancelFriendRequest,
  claimBattlePassTier,
  claimQuest,
  getSocialSnapshot,
  removeFriend,
  resolveSessionAccount,
  respondFriendRequest,
  respondRoomInvite,
  scratchTicket,
  searchAccounts,
  sendFriendRequest,
  sendRoomInvite,
  spinDailyWheel,
} from '../server/accountService.ts';
import { RATE_LIMIT_ERROR_MESSAGE, checkRateLimit } from '../server/rateLimit.ts';
import {
  applyAuthCors,
  getBearerToken,
  getQueryParam,
  handleApiError,
  readJsonBody,
  sendJson,
  type VercelReq,
  type VercelRes,
} from './_http.ts';

export default async function handler(req: VercelReq, res: VercelRes) {
  if (applyAuthCors(req, res)) return;

  try {
    const token = getBearerToken(req);
    const rec = await resolveSessionAccount(token);
    if (!rec) {
      sendJson(res, 401, { error: 'Bitte melde dich zuerst an.' });
      return;
    }

    if (req.method === 'GET') {
      const search = getQueryParam(req, 'search').trim();
      if (search) {
        const results = await searchAccounts(search, rec.id);
        sendJson(res, 200, { results });
        return;
      }
      const snapshot = await getSocialSnapshot(rec.id);
      sendJson(res, 200, { snapshot });
      return;
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const action = String(body.action || '');

      if (action === 'friend_request') {
        if (!checkRateLimit(`social:freq:${rec.id}`, 30, 5 * 60_000)) {
          sendJson(res, 429, { error: RATE_LIMIT_ERROR_MESSAGE });
          return;
        }
        const result = await sendFriendRequest(rec.id, body.target);
        if (!result.ok || !result.data) {
          sendJson(res, result.status, { error: result.error });
          return;
        }
        sendJson(res, 200, result.data);
        return;
      }

      if (action === 'friend_respond') {
        const result = await respondFriendRequest(rec.id, body.fromUserId, Boolean(body.accept));
        if (!result.ok || !result.data) {
          sendJson(res, result.status, { error: result.error });
          return;
        }
        sendJson(res, 200, result.data);
        return;
      }

      if (action === 'friend_cancel') {
        const result = await cancelFriendRequest(rec.id, body.toUserId);
        if (!result.ok || !result.data) {
          sendJson(res, result.status, { error: result.error });
          return;
        }
        sendJson(res, 200, result.data);
        return;
      }

      if (action === 'friend_remove') {
        const result = await removeFriend(rec.id, body.friendId);
        if (!result.ok || !result.data) {
          sendJson(res, result.status, { error: result.error });
          return;
        }
        sendJson(res, 200, result.data);
        return;
      }

      if (action === 'send_invite') {
        if (!checkRateLimit(`social:invite:${rec.id}`, 30, 5 * 60_000)) {
          sendJson(res, 429, { error: RATE_LIMIT_ERROR_MESSAGE });
          return;
        }
        const result = await sendRoomInvite(rec.id, body.toUserId, body.roomCode, body.kind);
        if (!result.ok || !result.data) {
          sendJson(res, result.status, { error: result.error });
          return;
        }
        sendJson(res, 200, result.data);
        return;
      }

      if (action === 'invite_respond') {
        const result = await respondRoomInvite(rec.id, body.inviteId, Boolean(body.accept));
        if (!result.ok || !result.data) {
          sendJson(res, result.status, { error: result.error });
          return;
        }
        sendJson(res, 200, result.data);
        return;
      }

      if (action === 'scratch_ticket') {
        const result = await scratchTicket(rec.id, body.ticketId);
        if (!result.ok || !result.data) {
          sendJson(res, result.status, { error: result.error });
          return;
        }
        sendJson(res, 200, result.data);
        return;
      }

      if (action === 'spin_wheel') {
        if (!checkRateLimit(`social:wheel:${rec.id}`, 10, 5 * 60_000)) {
          sendJson(res, 429, { error: RATE_LIMIT_ERROR_MESSAGE });
          return;
        }
        const result = await spinDailyWheel(rec.id);
        if (!result.ok || !result.data) {
          sendJson(res, result.status, { error: result.error });
          return;
        }
        sendJson(res, 200, result.data);
        return;
      }

      if (action === 'claim_quest') {
        if (!checkRateLimit(`social:quest:${rec.id}`, 40, 5 * 60_000)) {
          sendJson(res, 429, { error: RATE_LIMIT_ERROR_MESSAGE });
          return;
        }
        const result = await claimQuest(rec.id, body.questId);
        if (!result.ok || !result.data) {
          sendJson(res, result.status, { error: result.error });
          return;
        }
        sendJson(res, 200, result.data);
        return;
      }

      if (action === 'claim_battle_pass') {
        if (!checkRateLimit(`social:bp:${rec.id}`, 40, 5 * 60_000)) {
          sendJson(res, 429, { error: RATE_LIMIT_ERROR_MESSAGE });
          return;
        }
        const result = await claimBattlePassTier(rec.id, body.tier);
        if (!result.ok || !result.data) {
          sendJson(res, result.status, { error: result.error });
          return;
        }
        sendJson(res, 200, result.data);
        return;
      }

      sendJson(res, 400, { error: 'Unbekannte Aktion.' });
      return;
    }

    sendJson(res, 405, { error: 'Methode nicht erlaubt.' });
  } catch (err) {
    handleApiError(res, err);
  }
}

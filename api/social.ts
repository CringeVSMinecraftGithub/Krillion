import {
  cancelFriendRequest,
  getSocialSnapshot,
  removeFriend,
  respondFriendRequest,
  respondRoomInvite,
  searchAccounts,
  sendFriendRequest,
  sendRoomInvite,
} from '../server/accountService.ts';
import { RATE_LIMIT_ERROR_MESSAGE, checkRateLimit, getClientIp } from '../server/rateLimit.ts';
import {
  applyAuthCors,
  getQueryParam,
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

    if (req.method === 'GET') {
      const action = getQueryParam(req, 'action') || 'snapshot';
      if (action === 'search') {
        const ip = getClientIp(req);
        if (!checkRateLimit(`social:search:${ip}`, 40, 60_000)) {
          sendJson(res, 429, { ok: false, error: RATE_LIMIT_ERROR_MESSAGE });
          return;
        }
        const q = getQueryParam(req, 'q');
        const result = await searchAccounts(token, q);
        if (!result.ok || !result.data) {
          sendJson(res, result.status ?? 401, { ok: false, error: result.error });
          return;
        }
        sendJson(res, 200, { ok: true, users: result.data.users });
        return;
      }

      const result = await getSocialSnapshot(token);
      if (!result.ok || !result.data) {
        sendJson(res, result.status ?? 401, { ok: false, error: result.error });
        return;
      }
      sendJson(res, 200, { ok: true, social: result.data });
      return;
    }

    if (req.method === 'POST') {
      if (!isCsrfSafe(req)) {
        sendJson(res, 403, { ok: false, error: 'Anfrage aus Sicherheitsgründen blockiert.' });
        return;
      }

      const body = await readJsonBody(req);
      const action = String(body.action || getQueryParam(req, 'action') || '').trim();
      const ip = getClientIp(req);

      if (action === 'send_request') {
        if (!checkRateLimit(`social:req:${ip}`, 25, 60_000)) {
          sendJson(res, 429, { ok: false, error: RATE_LIMIT_ERROR_MESSAGE });
          return;
        }
        const result = await sendFriendRequest(token, {
          targetUserId: body.targetUserId,
          username: body.username,
        });
        if (!result.ok || !result.data) {
          sendJson(res, result.status ?? 400, { ok: false, error: result.error });
          return;
        }
        sendJson(res, 200, { ok: true, social: result.data });
        return;
      }

      if (action === 'respond_request') {
        const result = await respondFriendRequest(token, body.requestId, Boolean(body.accept));
        if (!result.ok || !result.data) {
          sendJson(res, result.status ?? 400, { ok: false, error: result.error });
          return;
        }
        sendJson(res, 200, { ok: true, social: result.data });
        return;
      }

      if (action === 'cancel_request') {
        const result = await cancelFriendRequest(token, body.requestId);
        if (!result.ok || !result.data) {
          sendJson(res, result.status ?? 400, { ok: false, error: result.error });
          return;
        }
        sendJson(res, 200, { ok: true, social: result.data });
        return;
      }

      if (action === 'remove_friend') {
        const result = await removeFriend(token, body.friendId);
        if (!result.ok || !result.data) {
          sendJson(res, result.status ?? 400, { ok: false, error: result.error });
          return;
        }
        sendJson(res, 200, { ok: true, social: result.data });
        return;
      }

      if (action === 'send_invite') {
        if (!checkRateLimit(`social:inv:${ip}`, 30, 60_000)) {
          sendJson(res, 429, { ok: false, error: RATE_LIMIT_ERROR_MESSAGE });
          return;
        }
        const result = await sendRoomInvite(token, {
          toUserId: body.toUserId,
          roomCode: body.roomCode,
          kind: body.kind,
        });
        if (!result.ok || !result.data) {
          sendJson(res, result.status ?? 400, { ok: false, error: result.error });
          return;
        }
        sendJson(res, 200, { ok: true, ...result.data });
        return;
      }

      if (action === 'respond_invite') {
        const result = await respondRoomInvite(token, body.inviteId, Boolean(body.accept));
        if (!result.ok) {
          sendJson(res, result.status ?? 400, {
            ok: false,
            error: result.error,
            social: result.data?.social,
          });
          return;
        }
        sendJson(res, 200, {
          ok: true,
          roomCode: result.data?.roomCode,
          social: result.data?.social,
        });
        return;
      }

      sendJson(res, 400, { ok: false, error: 'Unbekannte Aktion.' });
      return;
    }

    sendJson(res, 405, { ok: false, error: 'Methode nicht erlaubt.' });
  } catch (err) {
    handleApiError(res, err);
  }
}

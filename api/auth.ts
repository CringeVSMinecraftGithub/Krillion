import {
  deleteAccount,
  loginAccount,
  registerAccount,
  removeAccountAvatar,
  resolveSessionAccount,
  revokeSessionToken,
  toPublicAccount,
  updateAccountAvatar,
  updateAccountProfile,
} from '../server/accountService.ts';
import { RATE_LIMIT_ERROR_MESSAGE, checkRateLimit, getClientIp } from '../server/rateLimit.ts';
import {
  applyAuthCors,
  getBearerToken,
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

    if (req.method === 'GET') {
      if (!token) {
        sendJson(res, 401, { error: 'Nicht angemeldet.' });
        return;
      }
      const rec = await resolveSessionAccount(token);
      if (!rec) {
        sendJson(res, 401, { error: 'Sitzung abgelaufen.' });
        return;
      }
      sendJson(res, 200, { account: toPublicAccount(rec) });
      return;
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const action = String(body.action || '');
      const ip = getClientIp(req);

      if (action === 'register') {
        if (!checkRateLimit(`auth:register:${ip}`, 10, 10 * 60_000)) {
          sendJson(res, 429, { error: RATE_LIMIT_ERROR_MESSAGE });
          return;
        }
        const result = await registerAccount({
          username: body.username,
          password: body.password,
          displayName: body.displayName,
        });
        if (!result.ok || !result.data) {
          sendJson(res, result.status, { error: result.error });
          return;
        }
        sendJson(res, 201, result.data);
        return;
      }

      if (action === 'login') {
        if (!checkRateLimit(`auth:login:${ip}`, 20, 5 * 60_000)) {
          sendJson(res, 429, { error: RATE_LIMIT_ERROR_MESSAGE });
          return;
        }
        const result = await loginAccount({
          username: body.username,
          password: body.password,
        });
        if (!result.ok || !result.data) {
          sendJson(res, result.status, { error: result.error });
          return;
        }
        sendJson(res, 200, result.data);
        return;
      }

      if (action === 'logout') {
        if (token) {
          await revokeSessionToken(token);
        }
        sendJson(res, 200, { ok: true });
        return;
      }

      // Authenticated profile actions below
      const rec = await resolveSessionAccount(token);
      if (!rec) {
        sendJson(res, 401, { error: 'Bitte melde dich zuerst an.' });
        return;
      }

      if (action === 'update_profile') {
        const result = await updateAccountProfile(rec.id, {
          displayName: body.displayName,
          color: body.color,
          avatar: body.avatar,
          useCustomAvatar: body.useCustomAvatar,
          equippedPet: body.equippedPet,
          avatarAnimation: body.avatarAnimation,
          avatarFrame: body.avatarFrame,
          showLevelInGame: body.showLevelInGame,
        });
        if (!result.ok || !result.data) {
          sendJson(res, result.status, { error: result.error });
          return;
        }
        sendJson(res, 200, result.data);
        return;
      }

      if (action === 'update_avatar') {
        if (!checkRateLimit(`auth:avatar:${rec.id}`, 15, 5 * 60_000)) {
          sendJson(res, 429, { error: RATE_LIMIT_ERROR_MESSAGE });
          return;
        }
        const result = await updateAccountAvatar(rec.id, body.imageBase64);
        if (!result.ok || !result.data) {
          sendJson(res, result.status, { error: result.error });
          return;
        }
        sendJson(res, 200, result.data);
        return;
      }

      if (action === 'remove_avatar') {
        const result = await removeAccountAvatar(rec.id);
        if (!result.ok || !result.data) {
          sendJson(res, result.status, { error: result.error });
          return;
        }
        sendJson(res, 200, result.data);
        return;
      }

      if (action === 'delete_account') {
        const ip = getClientIp(req);
        if (!checkRateLimit(`auth:delete:${ip}`, 10, 10 * 60_000)) {
          sendJson(res, 429, { error: RATE_LIMIT_ERROR_MESSAGE });
          return;
        }
        const result = await deleteAccount(rec.id, body.password);
        if (!result.ok) {
          sendJson(res, result.status, { error: result.error });
          return;
        }
        if (token) {
          await revokeSessionToken(token);
        }
        sendJson(res, 200, { ok: true });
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

import {
  buyScratchTicket,
  claimAccountBattlePassTier,
  claimAccountQuest,
  deleteOwnAccount,
  getMeAccount,
  loginAccount,
  openTreasureChest,
  playDailyShellGame,
  registerAccount,
  removeAccountAvatar,
  revokeSession,
  scratchAccountTicket,
  spinDailyWheel,
  updateAccountProfile,
  uploadAccountAvatar,
} from '../server/accountService.ts';
import { RATE_LIMIT_ERROR_MESSAGE, checkRateLimit, getClientIp } from '../server/rateLimit.ts';
import {
  applyAuthCors,
  clearSessionCookie,
  getQueryParam,
  getSessionToken,
  handleApiError,
  isCsrfSafe,
  readJsonBody,
  sendJson,
  setSessionCookie,
  type VercelReq,
  type VercelRes,
} from './_http.ts';

export default async function handler(req: VercelReq, res: VercelRes) {
  if (applyAuthCors(req, res)) return;

  try {
    const token = getSessionToken(req);

    if (req.method === 'GET') {
      const action = getQueryParam(req, 'action') || 'me';
      if (action === 'me') {
        const result = await getMeAccount(token);
        if (!result.ok || !result.data) {
          if (token) clearSessionCookie(req, res);
          sendJson(res, 200, { ok: false, account: null, authToken: null });
          return;
        }
        sendJson(res, 200, {
          ok: true,
          account: result.data.account,
          authToken: result.data.authToken,
        });
        return;
      }
      sendJson(res, 400, { ok: false, error: 'Unbekannte Aktion.' });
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

      if (action === 'register') {
        if (!checkRateLimit(`auth:register:${ip}`, 10, 60_000 * 10)) {
          sendJson(res, 429, { ok: false, error: RATE_LIMIT_ERROR_MESSAGE });
          return;
        }
        const result = await registerAccount({
          username: body.username,
          password: body.password,
          displayName: body.displayName,
          color: body.color,
        });
        if (!result.ok || !result.data) {
          sendJson(res, result.status ?? 400, { ok: false, error: result.error });
          return;
        }
        setSessionCookie(req, res, result.data.authToken);
        sendJson(res, 201, {
          ok: true,
          account: result.data.account,
          authToken: result.data.authToken,
        });
        return;
      }

      if (action === 'login') {
        if (!checkRateLimit(`auth:login:${ip}`, 20, 60_000 * 5)) {
          sendJson(res, 429, { ok: false, error: RATE_LIMIT_ERROR_MESSAGE });
          return;
        }
        const result = await loginAccount({
          username: body.username,
          password: body.password,
        });
        if (!result.ok || !result.data) {
          sendJson(res, result.status ?? 401, { ok: false, error: result.error });
          return;
        }
        setSessionCookie(req, res, result.data.authToken);
        sendJson(res, 200, {
          ok: true,
          account: result.data.account,
          authToken: result.data.authToken,
        });
        return;
      }

      if (action === 'logout') {
        await revokeSession(token);
        clearSessionCookie(req, res);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (action === 'delete_account') {
        const result = await deleteOwnAccount(token, body.password);
        if (!result.ok) {
          sendJson(res, result.status ?? 400, { ok: false, error: result.error });
          return;
        }
        clearSessionCookie(req, res);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (action === 'update_profile') {
        const result = await updateAccountProfile(token, body);
        if (!result.ok || !result.data) {
          sendJson(res, result.status ?? 400, { ok: false, error: result.error });
          return;
        }
        sendJson(res, 200, { ok: true, account: result.data.account });
        return;
      }

      if (action === 'upload_avatar') {
        if (!checkRateLimit(`auth:avatar:${ip}`, 15, 60_000 * 5)) {
          sendJson(res, 429, { ok: false, error: RATE_LIMIT_ERROR_MESSAGE });
          return;
        }
        const result = await uploadAccountAvatar(token, body.dataUrl ?? body.imageBase64);
        if (!result.ok || !result.data) {
          sendJson(res, result.status ?? 400, { ok: false, error: result.error });
          return;
        }
        sendJson(res, 200, { ok: true, account: result.data.account });
        return;
      }

      if (action === 'remove_avatar') {
        const result = await removeAccountAvatar(token);
        if (!result.ok || !result.data) {
          sendJson(res, result.status ?? 400, { ok: false, error: result.error });
          return;
        }
        sendJson(res, 200, { ok: true, account: result.data.account });
        return;
      }

      if (action === 'scratch_ticket') {
        const result = await scratchAccountTicket(token, body.ticketId);
        if (!result.ok || !result.data) {
          sendJson(res, result.status ?? 400, { ok: false, error: result.error });
          return;
        }
        sendJson(res, 200, { ok: true, ...result.data });
        return;
      }

      if (action === 'spin_wheel') {
        const result = await spinDailyWheel(token);
        if (!result.ok || !result.data) {
          sendJson(res, result.status ?? 400, { ok: false, error: result.error });
          return;
        }
        sendJson(res, 200, { ok: true, ...result.data });
        return;
      }

      if (action === 'play_shell_game') {
        if (!checkRateLimit(`auth:shell:${ip}`, 20, 60_000 * 5)) {
          sendJson(res, 429, { ok: false, error: RATE_LIMIT_ERROR_MESSAGE });
          return;
        }
        const result = await playDailyShellGame(token, body.pickedIndex);
        if (!result.ok || !result.data) {
          sendJson(res, result.status ?? 400, { ok: false, error: result.error });
          return;
        }
        sendJson(res, 200, { ok: true, ...result.data });
        return;
      }

      if (action === 'open_chest') {
        if (!checkRateLimit(`auth:chest:${ip}`, 30, 60_000 * 5)) {
          sendJson(res, 429, { ok: false, error: RATE_LIMIT_ERROR_MESSAGE });
          return;
        }
        const result = await openTreasureChest(token, body.tier);
        if (!result.ok || !result.data) {
          sendJson(res, result.status ?? 400, { ok: false, error: result.error });
          return;
        }
        sendJson(res, 200, { ok: true, ...result.data });
        return;
      }

      if (action === 'buy_ticket') {
        if (!checkRateLimit(`auth:buyticket:${ip}`, 30, 60_000 * 5)) {
          sendJson(res, 429, { ok: false, error: RATE_LIMIT_ERROR_MESSAGE });
          return;
        }
        const result = await buyScratchTicket(token);
        if (!result.ok || !result.data) {
          sendJson(res, result.status ?? 400, { ok: false, error: result.error });
          return;
        }
        sendJson(res, 200, { ok: true, ...result.data });
        return;
      }

      if (action === 'claim_quest') {
        const result = await claimAccountQuest(token, body.questId);
        if (!result.ok || !result.data) {
          sendJson(res, result.status ?? 400, { ok: false, error: result.error });
          return;
        }
        sendJson(res, 200, { ok: true, ...result.data });
        return;
      }

      if (action === 'claim_battle_pass') {
        const result = await claimAccountBattlePassTier(token, body.tier);
        if (!result.ok || !result.data) {
          sendJson(res, result.status ?? 400, { ok: false, error: result.error });
          return;
        }
        sendJson(res, 200, { ok: true, ...result.data });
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

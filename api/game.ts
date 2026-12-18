import {
  buildClientRoomState,
  createStoredRoom,
  getAndAdvanceStoredRoom,
  handleStoredRoomAction,
  joinStoredRoom,
} from '../server/gameCore.ts';
import { RATE_LIMIT_ERROR_MESSAGE, checkRateLimit, getClientIp } from '../server/rateLimit.ts';
import { isEphemeralServerlessStorage } from '../server/storage.ts';
import {
  applyCors,
  getQueryParam,
  getSessionToken,
  handleApiError,
  readJsonBody,
  sendJson,
  type VercelReq,
  type VercelRes,
} from './_http.ts';

function buildMissingRoomPayload(fallbackMsg = 'Raum existiert nicht mehr.') {
  if (isEphemeralServerlessStorage()) {
    return {
      expired: true,
      ephemeralStorage: true,
      error:
        'Raum nicht gefunden. Auf Vercel bitte einmalig unter Storage eine Redis/KV-Datenbank verbinden.',
    };
  }
  return { expired: true, error: fallbackMsg };
}

function parseNonNegInt(raw: string): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

const POST_RATE_LIMITS: Record<string, { max: number; windowMs: number }> = {
  create_room: { max: 12, windowMs: 60_000 },
  join_room: { max: 30, windowMs: 60_000 },
  submit_word: { max: 90, windowMs: 60_000 },
};

export default async function handler(req: VercelReq, res: VercelRes) {
  if (applyCors(req, res)) return;

  try {
    if (req.method === 'GET') {
      const code = getQueryParam(req, 'code').trim().toUpperCase();
      const playerId = getQueryParam(req, 'playerId').trim();
      if (!code || !playerId) {
        sendJson(res, 400, { error: 'code und playerId erforderlich.' });
        return;
      }

      const result = await getAndAdvanceStoredRoom(code, playerId);
      if (result.expired || !result.room) {
        sendJson(res, 404, buildMissingRoomPayload());
        return;
      }
      if (result.kicked) {
        sendJson(res, 200, { kicked: true, reason: 'Du bist nicht mehr im Raum.' });
        return;
      }

      const sinceVersion = parseNonNegInt(getQueryParam(req, 'sinceVersion'));
      const typingAt = parseNonNegInt(getQueryParam(req, 'typingAt'));
      const curVer = result.room.version ?? 1;
      if (sinceVersion > 0 && curVer === sinceVersion) {
        const now = Date.now();
        const previewMatchesTurn =
          result.room.phase === 'PLAYING' &&
          result.room.typingPreview &&
          result.room.typingPreview.turnNumber === result.room.turnNumber &&
          (result.room.settings.teamMode
            ? Boolean(
                result.room.activeTeam &&
                  result.room.players[result.room.typingPreview.playerId]?.team ===
                    result.room.activeTeam
              )
            : result.room.typingPreview.playerId === result.room.activePlayerId);
        const curTypingAt =
          previewMatchesTurn && result.room.typingPreview
            ? result.room.typingPreview.updatedAt
            : 0;
        if (curTypingAt <= typingAt) {
          sendJson(res, 200, { unchanged: true, serverTime: now });
          return;
        }
      }

      sendJson(res, 200, { state: buildClientRoomState(result.room, playerId) });
      return;
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const type = String(body.type || '');
      const playerToken = String(body.playerToken || '').trim();

      const limitCfg = POST_RATE_LIMITS[type];
      if (limitCfg) {
        const ip = getClientIp(req);
        if (!checkRateLimit(`game:${type}:${ip}`, limitCfg.max, limitCfg.windowMs)) {
          sendJson(res, 429, { error: RATE_LIMIT_ERROR_MESSAGE });
          return;
        }
      }

      const authToken = getSessionToken(req) ?? (typeof body.authToken === 'string' ? body.authToken : undefined);

      if (type === 'create_room') {
        const { room, playerId } = await createStoredRoom(
          String(body.playerName || 'Spieler 1'),
          playerToken,
          body.settings as Record<string, unknown> | undefined,
          { color: body.color, avatar: body.avatar, authToken }
        );
        sendJson(res, 200, { state: buildClientRoomState(room, playerId) });
        return;
      }

      if (type === 'join_room') {
        const requestedCode = String(body.roomCode || '').trim().toUpperCase();
        const result = await joinStoredRoom(
          requestedCode,
          String(body.playerName || 'Spieler'),
          playerToken,
          { color: body.color, avatar: body.avatar, authToken }
        );
        if (result.error || !result.room) {
          if (result.notFound) {
            sendJson(
              res,
              404,
              buildMissingRoomPayload(result.error || `Raum „${requestedCode}“ nicht gefunden.`)
            );
            return;
          }
          sendJson(res, 400, { error: result.error || 'Beitritt fehlgeschlagen.' });
          return;
        }
        sendJson(res, 200, { state: buildClientRoomState(result.room, playerToken) });
        return;
      }

      const roomCode = String(body.roomCode || '').trim().toUpperCase();
      const outcome = await handleStoredRoomAction({
        roomCode,
        playerId: playerToken,
        action: authToken ? { ...body, authToken } : body,
      });

      if (outcome.left) {
        sendJson(res, 200, { left: true });
        return;
      }

      if (outcome.expired) {
        sendJson(res, 404, buildMissingRoomPayload(outcome.error));
        return;
      }

      if (outcome.kicked) {
        sendJson(res, 200, {
          kicked: true,
          reason: outcome.error || 'Du bist nicht mehr in diesem Raum.',
        });
        return;
      }

      if (outcome.transient) {
        sendJson(res, 503, {
          transient: true,
          error: outcome.error || 'Kurzer Konflikt – bitte nochmal versuchen.',
        });
        return;
      }

      if (outcome.error && !outcome.room) {
        sendJson(res, 400, { error: outcome.error });
        return;
      }

      sendJson(res, 200, {
        state: outcome.room ? buildClientRoomState(outcome.room, playerToken) : undefined,
        wordFeedback: outcome.wordFeedback,
        error: outcome.error,
      });
      return;
    }

    sendJson(res, 405, { error: 'Methode nicht erlaubt.' });
  } catch (err) {
    handleApiError(res, err);
  }
}

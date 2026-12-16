import {
  buildClientRoomState,
  createStoredRoom,
  getAndAdvanceStoredRoom,
  handleStoredRoomAction,
  joinStoredRoom,
} from '../server/gameCore.ts';
import { isEphemeralServerlessStorage } from '../server/storage.ts';
import {
  applyCors,
  getQueryParam,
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

      sendJson(res, 200, { state: buildClientRoomState(result.room, playerId) });
      return;
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const type = String(body.type || '');
      const playerToken = String(body.playerToken || '').trim();

      if (type === 'create_room') {
        const { room, playerId } = await createStoredRoom(
          String(body.playerName || 'Spieler 1'),
          playerToken,
          body.settings as Record<string, unknown> | undefined
        );
        sendJson(res, 200, { state: buildClientRoomState(room, playerId) });
        return;
      }

      if (type === 'join_room') {
        const requestedCode = String(body.roomCode || '').trim().toUpperCase();
        const result = await joinStoredRoom(
          requestedCode,
          String(body.playerName || 'Spieler'),
          playerToken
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
        action: body,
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

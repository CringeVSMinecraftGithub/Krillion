import {
  advanceTimersInRoom,
  buildClientRoomState,
  createStoredRoom,
  handleStoredRoomAction,
  joinStoredRoom,
  type SerializableRoom,
} from '../server/gameCore.ts';
import { loadRoomStateJson, saveRoomStateJson } from '../server/storage.ts';
import { getQueryParam, readJsonBody, sendJson, type VercelReq, type VercelRes } from './_http.ts';

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method === 'GET') {
    const code = getQueryParam(req, 'code').trim().toUpperCase();
    const playerId = getQueryParam(req, 'playerId').trim();
    if (!code || !playerId) {
      sendJson(res, 400, { error: 'code und playerId erforderlich.' });
      return;
    }

    const raw = await loadRoomStateJson(code);
    if (!raw) {
      sendJson(res, 404, { expired: true, error: 'Raum existiert nicht mehr.' });
      return;
    }

    const room = JSON.parse(raw) as SerializableRoom;
    const changed = await advanceTimersInRoom(room);

    if (!room.players[playerId]) {
      sendJson(res, 200, { kicked: true, reason: 'Du bist nicht mehr im Raum.' });
      return;
    }

    if (changed) {
      await saveRoomStateJson(code, JSON.stringify(room));
    }

    sendJson(res, 200, { state: buildClientRoomState(room, playerId) });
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
      const result = await joinStoredRoom(
        String(body.roomCode || ''),
        String(body.playerName || 'Spieler'),
        playerToken
      );
      if (result.error || !result.room) {
        sendJson(res, 404, { error: result.error || 'Raum nicht gefunden.' });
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
}

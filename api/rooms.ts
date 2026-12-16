import { listPublicStoredRooms } from '../server/gameCore.ts';
import { applyCors, handleApiError, sendJson, type VercelReq, type VercelRes } from './_http.ts';

export default async function handler(req: VercelReq, res: VercelRes) {
  if (applyCors(req, res)) return;
  try {
    const rooms = await listPublicStoredRooms();
    sendJson(res, 200, { rooms });
  } catch (err) {
    handleApiError(res, err);
  }
}

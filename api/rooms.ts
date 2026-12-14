import { listPublicStoredRooms } from '../server/gameCore.ts';
import { sendJson, type VercelReq, type VercelRes } from './_http.ts';

export default async function handler(_req: VercelReq, res: VercelRes) {
  const rooms = await listPublicStoredRooms();
  sendJson(res, 200, { rooms });
}

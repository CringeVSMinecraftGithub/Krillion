import { getPlayerStatsAsync } from '../../server/storage.ts';
import {
  applyCors,
  getQueryParam,
  handleApiError,
  sendJson,
  type VercelReq,
  type VercelRes,
} from '../_http.ts';

export default async function handler(req: VercelReq, res: VercelRes) {
  if (applyCors(req, res)) return;
  try {
    const key = getQueryParam(req, 'playerKey').trim();
    if (!key) {
      sendJson(res, 400, { error: 'Ungültiger Spieler-Schlüssel.' });
      return;
    }
    const stats = await getPlayerStatsAsync(key);
    sendJson(res, 200, { stats });
  } catch (err) {
    handleApiError(res, err);
  }
}

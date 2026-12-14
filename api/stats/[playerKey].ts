import { getPlayerStatsAsync } from '../../server/storage.ts';
import { getQueryParam, sendJson, type VercelReq, type VercelRes } from '../_http.ts';

export default async function handler(req: VercelReq, res: VercelRes) {
  const key = getQueryParam(req, 'playerKey').trim();
  if (!key) {
    sendJson(res, 400, { error: 'Ungültiger Spieler-Schlüssel.' });
    return;
  }
  const stats = await getPlayerStatsAsync(key);
  sendJson(res, 200, { stats });
}

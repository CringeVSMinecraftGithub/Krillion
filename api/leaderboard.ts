import { getLeaderboardAsync, getRecentMatchesAsync } from '../server/storage.ts';
import { applyCors, handleApiError, sendJson, type VercelReq, type VercelRes } from './_http.ts';

export default async function handler(req: VercelReq, res: VercelRes) {
  if (applyCors(req, res)) return;
  try {
    const [players, recentMatches] = await Promise.all([
      getLeaderboardAsync(25),
      getRecentMatchesAsync(15),
    ]);
    sendJson(res, 200, { players, recentMatches });
  } catch (err) {
    handleApiError(res, err);
  }
}

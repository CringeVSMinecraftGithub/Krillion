import { getLeaderboardAsync, getRecentMatchesAsync } from '../server/storage.ts';
import { sendJson, type VercelReq, type VercelRes } from './_http.ts';

export default async function handler(_req: VercelReq, res: VercelRes) {
  const [players, recentMatches] = await Promise.all([
    getLeaderboardAsync(25),
    getRecentMatchesAsync(15),
  ]);
  sendJson(res, 200, { players, recentMatches });
}

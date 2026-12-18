import { getStoredAvatarBinary } from '../server/accountService.ts';
import { getQueryParam, handleApiError, type VercelReq, type VercelRes } from './_http.ts';

export default async function handler(req: VercelReq, res: VercelRes) {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.statusCode = 405;
      res.end('Method Not Allowed');
      return;
    }
    const id = getQueryParam(req, 'id').trim();
    const avatar = await getStoredAvatarBinary(id);
    if (!avatar) {
      res.statusCode = 404;
      res.end('Not Found');
      return;
    }
    res.setHeader('Content-Type', avatar.mime);
    res.setHeader('Content-Length', String(avatar.buffer.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
    res.statusCode = 200;
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    res.end(avatar.buffer);
  } catch (err) {
    handleApiError(res, err);
  }
}

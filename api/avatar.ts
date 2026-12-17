import { getAccountAvatarBinary } from '../server/accountService.ts';
import { getQueryParam, handleApiError, type VercelReq, type VercelRes } from './_http.ts';

const USER_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;

export default async function handler(req: VercelReq, res: VercelRes) {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.statusCode = 405;
      res.end();
      return;
    }

    const id = getQueryParam(req, 'id').trim();
    if (!USER_ID_RE.test(id)) {
      res.statusCode = 400;
      res.end();
      return;
    }

    const asset = await getAccountAvatarBinary(id);
    if (!asset) {
      res.statusCode = 404;
      res.end();
      return;
    }

    res.setHeader('Content-Type', asset.mime);
    res.setHeader('Content-Length', String(asset.buffer.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
    res.statusCode = 200;
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    res.end(asset.buffer);
  } catch (err) {
    handleApiError(res, err);
  }
}

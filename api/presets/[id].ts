import { deletePresetAsync } from '../../server/storage.ts';
import { getQueryParam, sendJson, type VercelReq, type VercelRes } from '../_http.ts';

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'DELETE') {
    sendJson(res, 405, { error: 'Methode nicht erlaubt.' });
    return;
  }
  const id = Number(getQueryParam(req, 'id'));
  if (!Number.isFinite(id)) {
    sendJson(res, 400, { error: 'Ungültige Preset-ID.' });
    return;
  }
  await deletePresetAsync(id);
  sendJson(res, 200, { ok: true });
}

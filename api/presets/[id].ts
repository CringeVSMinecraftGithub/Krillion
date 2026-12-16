import { deletePresetAsync } from '../../server/storage.ts';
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
  } catch (err) {
    handleApiError(res, err);
  }
}

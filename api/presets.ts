import type { RoomSettings } from '../src/shared/types.ts';
import { deletePresetAsync, listSavedPresetsAsync, savePresetAsync } from '../server/storage.ts';
import {
  applyCors,
  getQueryParam,
  handleApiError,
  readJsonBody,
  sendJson,
  type VercelReq,
  type VercelRes,
} from './_http.ts';

export default async function handler(req: VercelReq, res: VercelRes) {
  if (applyCors(req, res)) return;
  try {
    if (req.method === 'GET') {
      sendJson(res, 200, { presets: await listSavedPresetsAsync() });
      return;
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const name = body.name;
      const settings = body.settings;
      if (!name || typeof name !== 'string' || !settings || typeof settings !== 'object') {
        sendJson(res, 400, { error: 'Name und Einstellungen sind erforderlich.' });
        return;
      }
      const created = await savePresetAsync(name, settings as RoomSettings);
      sendJson(res, 200, { preset: created });
      return;
    }

    if (req.method === 'DELETE') {
      const rawId = getQueryParam(req, 'id').trim();
      const id = rawId ? Number(rawId) : Number.NaN;
      if (!Number.isFinite(id)) {
        sendJson(res, 400, { error: 'Ungültige Preset-ID.' });
        return;
      }
      await deletePresetAsync(id);
      sendJson(res, 200, { ok: true });
      return;
    }

    sendJson(res, 405, { error: 'Methode nicht erlaubt.' });
  } catch (err) {
    handleApiError(res, err);
  }
}

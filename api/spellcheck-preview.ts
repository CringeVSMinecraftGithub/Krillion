import { germanDict } from '../server/germanDictionary.ts';
import { readJsonBody, sendJson, type VercelReq, type VercelRes } from './_http.ts';

export default async function handler(req: VercelReq, res: VercelRes) {
  const body = await readJsonBody(req);
  const word = String(body.word ?? '').trim();
  const customWords = Array.isArray(body.customWords)
    ? body.customWords.map((w: unknown) => String(w))
    : [];
  const analysis = germanDict.analyzeWord(word, customWords);
  sendJson(res, 200, { analysis });
}

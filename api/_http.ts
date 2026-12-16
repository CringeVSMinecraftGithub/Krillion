import type { IncomingMessage, ServerResponse } from 'http';
import { StorageUnavailableError } from '../server/storage.ts';

export interface VercelReq extends IncomingMessage {
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

export interface VercelRes extends ServerResponse {
  status?: (code: number) => VercelRes;
  json?: (data: unknown) => void;
}

export function applyCors(req: VercelReq, res: VercelRes): boolean {
  const origin = req.headers.origin;
  res.setHeader('Access-Control-Allow-Origin', origin ? String(origin) : '*');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return true;
  }
  return false;
}

export function sendJson(res: VercelRes, statusCode: number, data: unknown): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.statusCode = statusCode;
  res.end(JSON.stringify(data));
}

export function handleApiError(res: VercelRes, err: unknown): void {
  if (err instanceof StorageUnavailableError) {
    sendJson(res, 503, {
      transient: true,
      error: 'Speicher kurz nicht erreichbar – verbinde erneut...',
    });
    return;
  }
  sendJson(res, 500, {
    transient: true,
    error: 'Serverfehler – bitte kurz warten.',
  });
}

export async function readJsonBody(req: VercelReq): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function getQueryParam(req: VercelReq, key: string): string {
  if (req.query && req.query[key] !== undefined) {
    const val = req.query[key];
    return Array.isArray(val) ? String(val[0] ?? '') : String(val ?? '');
  }
  const url = new URL(req.url || '/', 'http://localhost');
  return url.searchParams.get(key) ?? '';
}

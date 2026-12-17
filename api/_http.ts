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

export class PayloadTooLargeError extends Error {
  constructor(message = 'Anfrage ist zu groß.') {
    super(message);
    this.name = 'PayloadTooLargeError';
  }
}

const MAX_JSON_BODY_BYTES = 512 * 1024;

export function isAllowedAuthOrigin(req: IncomingMessage, origin: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;

  const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    ?.trim()
    .toLowerCase();
  if (hostHeader && parsed.host.toLowerCase() === hostHeader) {
    return true;
  }

  const appUrl = (process.env.APP_URL || '').trim();
  if (appUrl) {
    try {
      if (new URL(appUrl).origin.toLowerCase() === parsed.origin.toLowerCase()) {
        return true;
      }
    } catch {
      // Ignore malformed APP_URL
    }
  }

  const hostname = parsed.hostname.toLowerCase();
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return true;
  }

  return false;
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

/**
 * CORS helper for authenticated endpoints (/api/auth, /api/social).
 * Never emits Access-Control-Allow-Origin: *.
 */
export function applyAuthCors(req: VercelReq, res: VercelRes): boolean {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (origin && isAllowedAuthOrigin(req, origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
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

export function getBearerToken(req: IncomingMessage): string | undefined {
  const raw = req.headers.authorization;
  const header = Array.isArray(raw) ? raw[0] : raw;
  if (typeof header !== 'string') return undefined;
  const match = header.match(/^Bearer\s+([A-Za-z0-9_-]{16,128})$/i);
  return match ? match[1] : undefined;
}

export function sendJson(res: VercelRes, statusCode: number, data: unknown): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.statusCode = statusCode;
  res.end(JSON.stringify(data));
}

export function handleApiError(res: VercelRes, err: unknown): void {
  if (err instanceof PayloadTooLargeError) {
    sendJson(res, 413, { error: 'Die Datei oder Anfrage ist zu groß.' });
    return;
  }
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
    if (Buffer.byteLength(req.body, 'utf8') > MAX_JSON_BODY_BYTES) {
      throw new PayloadTooLargeError();
    }
    try {
      return JSON.parse(req.body) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > MAX_JSON_BODY_BYTES) {
      throw new PayloadTooLargeError();
    }
    chunks.push(buf);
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

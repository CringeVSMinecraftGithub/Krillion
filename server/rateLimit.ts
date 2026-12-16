import type { IncomingMessage } from 'http';

interface Bucket {
  count: number;
  resetAt: number;
}

const MAX_BUCKETS = 2500;
const buckets = new Map<string, Bucket>();

function pruneBuckets(now: number): void {
  for (const [key, bucket] of buckets.entries()) {
    if (bucket.resetAt <= now) {
      buckets.delete(key);
    }
  }
  if (buckets.size >= MAX_BUCKETS) {
    const excess = buckets.size - Math.floor(MAX_BUCKETS * 0.75);
    let removed = 0;
    for (const key of buckets.keys()) {
      buckets.delete(key);
      removed += 1;
      if (removed >= excess) break;
    }
  }
}

export function getClientIp(req: Pick<IncomingMessage, 'headers' | 'socket'>): string {
  const xff = req.headers['x-forwarded-for'];
  const rawXff = Array.isArray(xff) ? xff[0] : xff;
  if (typeof rawXff === 'string' && rawXff.trim()) {
    const first = rawXff.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = req.headers['x-real-ip'];
  const rawReal = Array.isArray(realIp) ? realIp[0] : realIp;
  if (typeof rawReal === 'string' && rawReal.trim()) {
    return rawReal.trim().slice(0, 64);
  }
  const remote = req.socket?.remoteAddress;
  return typeof remote === 'string' && remote ? remote.slice(0, 64) : 'unknown';
}

/**
 * Lightweight fixed-window in-memory rate limiter.
 * Returns true if the request is allowed, false if the limit was exceeded.
 */
export function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  if (buckets.size >= MAX_BUCKETS) {
    pruneBuckets(now);
  }
  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (existing.count >= maxRequests) {
    return false;
  }
  existing.count += 1;
  return true;
}

export const RATE_LIMIT_ERROR_MESSAGE = 'Zu viele Anfragen – bitte kurz warten.';

import { randomBytes } from 'node:crypto';
import type express from 'express';
import { getAccountByToken } from './accountStore.js';
import { getBearerToken } from './routeSupport.js';

const MAX_PNG_BYTES = 2_500_000;
const MAX_CACHE_ENTRIES = 40;
const CACHE_TTL_MS = 15 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

type CachedPassportImage = {
  bytes: Buffer;
  expiresAt: number;
};

type RateLimitBucket = {
  count: number;
  resetAt: number;
};

const isPngBuffer = (buffer: Buffer): boolean =>
  buffer.length >= 24 && buffer.subarray(0, 8).equals(PNG_MAGIC);

const decodeBase64Png = (raw: string): Buffer | null => {
  const cleaned = raw.replace(/^data:image\/png;base64,/i, '').trim();
  if (!cleaned) return null;
  if (cleaned.length > Math.ceil((MAX_PNG_BYTES * 4) / 3) + 128) return null;
  try {
    const buffer = Buffer.from(cleaned, 'base64');
    if (buffer.length > MAX_PNG_BYTES || !isPngBuffer(buffer)) return null;
    return buffer;
  } catch {
    return null;
  }
};

const resolveTelegramApiRoot = (): string => {
  const raw = (process.env.TELEGRAM_API_ROOT || '').trim().replace(/\/+$/, '');
  return raw || 'https://api.telegram.org';
};

export const registerSharePassportRoutes = (
  app: express.Express,
  options: {
    telegramBotToken: string;
    publicBaseUrl?: string;
    fetchImpl?: typeof fetch;
    now?: () => number;
    rateLimitMax?: number;
    rateLimitWindowMs?: number;
  }
) => {
  const cache = new Map<string, CachedPassportImage>();
  const rateBuckets = new Map<string, RateLimitBucket>();
  const now = options.now ?? (() => Date.now());
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const rateLimitMax = options.rateLimitMax ?? RATE_LIMIT_MAX_REQUESTS;
  const rateLimitWindowMs = options.rateLimitWindowMs ?? RATE_LIMIT_WINDOW_MS;

  const isRateLimited = (key: string): boolean => {
    const ts = now();
    for (const [bucketKey, bucket] of rateBuckets) {
      if (bucket.resetAt <= ts) rateBuckets.delete(bucketKey);
    }
    const existing = rateBuckets.get(key);
    if (!existing || existing.resetAt <= ts) {
      rateBuckets.set(key, { count: 1, resetAt: ts + rateLimitWindowMs });
      return false;
    }
    if (existing.count >= rateLimitMax) return true;
    existing.count += 1;
    return false;
  };

  const pruneCache = () => {
    const ts = now();
    for (const [key, value] of cache) {
      if (value.expiresAt <= ts) cache.delete(key);
    }
    while (cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (!oldest) break;
      cache.delete(oldest);
    }
  };

  app.post('/share/passport-image', async (req, res) => {
    const clientKey = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientKey)) {
      res.status(429).json({ error: 'too many share requests' });
      return;
    }
    const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '';
    const caption =
      typeof req.body?.caption === 'string' ? req.body.caption.trim().slice(0, 900) : '';
    const bytes = decodeBase64Png(imageBase64);
    if (!bytes) {
      res.status(400).json({ error: 'valid png imageBase64 (<= 2.5MB) is required' });
      return;
    }

    pruneCache();
    const token = randomBytes(16).toString('hex');
    cache.set(token, { bytes, expiresAt: now() + CACHE_TTL_MS });

    const publicBase = (options.publicBaseUrl || '').trim().replace(/\/+$/, '');
    const imagePath = `/api/share/passport-card/${token}.png`;
    const imageUrl = publicBase ? `${publicBase}${imagePath}` : imagePath;

    let sentToBot = false;
    const bearer = getBearerToken(req);
    if (bearer && options.telegramBotToken) {
      try {
        const account = await getAccountByToken(bearer);
        const telegramProvider = account?.providers.find((p) => p.kind === 'telegram');
        const chatId = telegramProvider?.externalId?.trim() || '';
        if (/^\d{5,20}$/.test(chatId)) {
          const form = new FormData();
          form.append('chat_id', chatId);
          if (caption) form.append('caption', caption);
          form.append(
            'photo',
            new Blob([new Uint8Array(bytes)], { type: 'image/png' }),
            'radioatlas-passport.png'
          );
          const botRes = await fetchImpl(
            `${resolveTelegramApiRoot()}/bot${options.telegramBotToken}/sendPhoto`,
            {
              method: 'POST',
              body: form
            }
          );
          sentToBot = botRes.ok;
        }
      } catch (err) {
        console.warn('[share-passport] sendPhoto failed:', err instanceof Error ? err.message : err);
      }
    }

    res.json({
      token,
      imageUrl,
      sentToBot
    });
  });

  app.get('/share/passport-card/:token.png', (req, res) => {
    const token = typeof req.params?.token === 'string' ? req.params.token.trim() : '';
    if (!/^[a-f0-9]{16,64}$/i.test(token)) {
      res.status(404).json({ error: 'image not found' });
      return;
    }
    const entry = cache.get(token);
    if (!entry || entry.expiresAt <= now()) {
      cache.delete(token);
      res.status(404).json({ error: 'image expired' });
      return;
    }
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(entry.bytes);
  });
};

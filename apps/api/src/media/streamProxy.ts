import { Buffer } from 'node:buffer';
import { PassThrough, Readable } from 'node:stream';
import type express from 'express';
import type { MediaRouteOptions } from './types.js';
import {
  fetchViaForeignEgress,
  isEgressHop,
  prefersForeignEgress,
  readForeignEgressConfig
} from './foreignEgress.js';
import {
  drainResponseBody,
  fetchCandidate,
  fetchUrlCandidates,
  noteHttpsUpgradeFailure,
  fetchWithDeadline,
  fetchWithTimeout,
  parseAndValidateHttpUrl,
  readBytesWithLimit,
  readTextWithLimit,
  rewriteM3U8,
  sendJsonError
} from './shared.js';
import { MediaOverloadError, ProtectedMediaRoute } from './protection.js';

const proxyTimeoutMs = (options: MediaRouteOptions) => options.upstreamTimeoutMs || 12_000;

// Idle/stall budget for the BODY transfer (separate from the headers fetch
// timeout). 0 / unset disables the watchdog.
const streamStallTimeoutMs = (options: MediaRouteOptions) => options.streamStallTimeoutMs ?? 20_000;

/**
 * Tear down the upstream read when the client disconnects mid-stream.
 *
 * A live radio response effectively never ends — the client (skip station, app
 * close, network drop) is what closes `res`. Node's pipe unpipes `res` on that
 * close but never destroys the source, so the upstream connection and the
 * 512KB PassThrough buffer leak until the upstream itself ends (for live radio:
 * never), accumulating per abandoned listen. Destroying the source on a
 * PREMATURE close cancels the upstream web body, which fires the agent-disposal
 * wrapper (shared.ts wrapResponseWithAgentDisposal) and releases the pinned
 * socket. A normal completion (`res.writableEnded`) is left untouched, so the
 * happy path is unchanged.
 */
export const wireClientDisconnectTeardown = (
  res: { writableEnded: boolean; on: (event: 'close', listener: () => void) => void },
  ...streams: Array<{ destroy: () => void }>
) => {
  res.on('close', () => {
    if (res.writableEnded) return;
    for (const stream of streams) {
      stream.destroy();
    }
  });
};

type StallSource = {
  on: (
    event: 'data' | 'end' | 'close' | 'error',
    listener: (...args: unknown[]) => void
  ) => void;
};

type StallTimers = {
  set: (callback: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clear: (handle: ReturnType<typeof setTimeout>) => void;
};

const defaultStallTimers: StallTimers = {
  set: (callback, ms) => setTimeout(callback, ms),
  clear: (handle) => clearTimeout(handle)
};

/**
 * Idle/stall watchdog for the upstream BODY transfer.
 *
 * fetchWithTimeout only bounds the HEADERS fetch — once headers arrive its
 * AbortController timer is cleared, so the body pipe runs with NO timeout. A
 * half-open upstream (sends 200 + headers, then goes silent) therefore leaks its
 * socket/fd and the 512KB PassThrough buffer for as long as the process lives.
 *
 * NB (corrected during review): this does NOT free a stuck concurrency slot —
 * ProtectedMediaRoute releases the slot in its `finally` the moment the stream
 * task resolves, i.e. at HEADER time, so a half-open body never held one. The
 * leak is real; the "pins one of 6 slots forever" story is not.
 *
 * This arms a timer that fires after `idleMs`
 * with no `data` from `source`; every chunk re-arms it, and `end`/`close`/
 * `error` disarm it for good.
 *
 * `onIdle` is the decision callback run when the timer fires: return `true` to
 * keep watching (the idle tick was just downstream backpressure — a slow/paused
 * CLIENT pauses the source, which also stops `data` — NOT an upstream stall), or
 * `false` to stop (the caller has torn the stream down). A live radio stream
 * sends data constantly, so on a healthy connection the timer is perpetually
 * re-armed and never fires.
 *
 * Pure + DI'd timers for unit testing. Returns a disposer. `idleMs <= 0` is a
 * no-op (watchdog disabled).
 */
export const wireStreamStallTimeout = (
  source: StallSource,
  idleMs: number,
  onIdle: () => boolean,
  timers: StallTimers = defaultStallTimers
): (() => void) => {
  if (!(idleMs > 0)) return () => {};
  let handle: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;

  const clear = () => {
    if (handle !== null) {
      timers.clear(handle);
      handle = null;
    }
  };
  const stop = () => {
    stopped = true;
    clear();
  };
  const arm = () => {
    if (stopped) return;
    clear();
    handle = timers.set(() => {
      handle = null;
      if (stopped) return;
      if (onIdle()) arm();
      else stop();
    }, idleMs);
  };

  source.on('data', arm);
  source.on('end', stop);
  source.on('close', stop);
  source.on('error', stop);
  // Arm immediately so a "headers then total silence" upstream (no `data` ever)
  // still trips, not just one that goes quiet mid-stream.
  arm();
  return stop;
};

const IMAGE_CACHE_TTL_MS = 1000 * 60 * 60 * 6;
const IMAGE_NEGATIVE_CACHE_TTL_MS = 1000 * 60 * 15;
const IMAGE_PROXY_MAX_BYTES = 1024 * 1024 * 2;

type StreamManifestResult = {
  kind: 'manifest';
  status: number;
  body: string;
  cacheTtlMs: number;
  contentType: string;
};

type StreamLiveResult = {
  kind: 'stream';
  status: number;
  body: NonNullable<Response['body']>;
  contentType: string;
  length: string | null;
  contentRange: string | null;
  acceptRanges: string | null;
};

type StreamEmptyResult = {
  kind: 'empty';
  status: number;
  contentType: string;
};

type StreamRouteResult = StreamManifestResult | StreamLiveResult | StreamEmptyResult;

type ImageRouteResult = {
  status: number;
  body: Buffer;
  contentType: string;
  cacheControl: string;
  etag: string | null;
  lastModified: string | null;
  cacheTtlMs: number;
  fallback: boolean;
};

const buildStreamFailurePayload = (
  target: URL,
  error: string,
  {
    failureKind = 'stream-unavailable',
    recoverable = true
  }: {
    failureKind?: 'rate-limited' | 'overloaded' | 'stream-unavailable';
    recoverable?: boolean;
  } = {}
) => ({
  error,
  failureKind,
  recoverable,
  url: target.toString()
});

const sendStreamFailure = (
  res: express.Response,
  status: number,
  target: URL,
  error: string,
  options?: {
    failureKind?: 'rate-limited' | 'overloaded' | 'stream-unavailable';
    recoverable?: boolean;
  }
) => {
  res.status(status).json(buildStreamFailurePayload(target, error, options));
};

const sanitizeArtworkLabel = (value: string) =>
  value
    .replace(/[^a-z0-9]+/gi, ' ')
    .trim()
    .slice(0, 14) || 'Radio';

const toArtworkFallback = (target: URL, reason: string): ImageRouteResult => {
  const hostLabel = sanitizeArtworkLabel(target.hostname.split('.')[0] || target.hostname || 'Radio');
  const reasonLabel = sanitizeArtworkLabel(reason);
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" role="img" aria-label="${hostLabel}">
  <defs>
    <linearGradient id="bg" x1="0%" x2="100%" y1="0%" y2="100%">
      <stop offset="0%" stop-color="#7ed7ff"/>
      <stop offset="50%" stop-color="#5cccb8"/>
      <stop offset="100%" stop-color="#1b3042"/>
    </linearGradient>
  </defs>
  <rect width="160" height="160" rx="28" fill="url(#bg)"/>
  <circle cx="46" cy="48" r="24" fill="rgba(255,255,255,0.18)"/>
  <circle cx="120" cy="122" r="34" fill="rgba(11,27,41,0.22)"/>
  <rect x="20" y="102" width="120" height="22" rx="11" fill="rgba(7,14,22,0.28)"/>
  <text x="80" y="76" text-anchor="middle" fill="#f5fbff" font-family="Arial, sans-serif" font-size="30" font-weight="700">${hostLabel.slice(0, 6)}</text>
  <text x="80" y="118" text-anchor="middle" fill="rgba(245,251,255,0.82)" font-family="Arial, sans-serif" font-size="11">${reasonLabel.slice(0, 16)}</text>
</svg>`;
  return {
    status: 200,
    body: Buffer.from(svg, 'utf8'),
    contentType: 'image/svg+xml; charset=utf-8',
    cacheControl: 'public, max-age=900, s-maxage=900',
    etag: null,
    lastModified: null,
    cacheTtlMs: IMAGE_NEGATIVE_CACHE_TTL_MS,
    fallback: true
  };
};

const isManifestRequest = (target: URL) => target.pathname.toLowerCase().endsWith('.m3u8');

const isImageContentType = (value: string) =>
  value.startsWith('image/') || value.includes('svg+xml');

const createStreamGuard = (options: MediaRouteOptions) =>
  new ProtectedMediaRoute<StreamRouteResult>({
    routeName: 'stream',
    maxConcurrency: options.streamConcurrency || 6,
    sharedMaxConcurrency: options.sharedConcurrency || 8,
    rateLimitPerWindow: options.streamRateLimitPerWindow || 90,
    rateLimitWindowMs: options.rateLimitWindowMs || 60_000
  });

const createImageGuard = (options: MediaRouteOptions) =>
  new ProtectedMediaRoute<ImageRouteResult>({
    routeName: 'image',
    maxConcurrency: options.imageConcurrency || 8,
    sharedMaxConcurrency: options.sharedConcurrency || 8,
    rateLimitPerWindow: options.imageRateLimitPerWindow || 180,
    rateLimitWindowMs: options.rateLimitWindowMs || 60_000
  });

export type WarmStreamEntry = {
  status: number;
  contentType: string;
  length: string | null;
  contentRange: string | null;
  acceptRanges: string | null;
  sourceStream: Readable;
  bufferStream: PassThrough;
  abort?: () => void;
};

export type WarmPoolTimers = {
  set: (callback: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clear: (handle: ReturnType<typeof setTimeout>) => void;
};

const defaultWarmTimers: WarmPoolTimers = {
  set: (callback, ms) => {
    const timer = setTimeout(callback, ms);
    timer.unref?.();
    return timer;
  },
  clear: (handle) => clearTimeout(handle)
};

export const WARM_STREAM_HIGH_WATER_MARK = 160 * 1024;
export const WARM_STREAM_TTL_MS = 10_000;
export const WARM_STREAM_MAX_ENTRIES = 16;

const isInitialOpenRange = (range: string | null): boolean =>
  !range || /^bytes=0-\s*$/i.test(range.trim());

export const createWarmStreamPool = ({
  maxEntries = WARM_STREAM_MAX_ENTRIES,
  ttlMs = WARM_STREAM_TTL_MS,
  timers = defaultWarmTimers
}: {
  maxEntries?: number;
  ttlMs?: number;
  timers?: WarmPoolTimers;
} = {}) => {
  type StoredEntry = {
    entry: WarmStreamEntry;
    timer: ReturnType<typeof setTimeout>;
    disposed: boolean;
    cleanupListeners: () => void;
  };
  const map = new Map<string, StoredEntry>();

  const destroyStored = (key: string, stored: StoredEntry, destroyStreams: boolean) => {
    if (stored.disposed) return;
    stored.disposed = true;
    timers.clear(stored.timer);
    stored.cleanupListeners();
    if (map.get(key) === stored) {
      map.delete(key);
    }
    if (destroyStreams) {
      stored.entry.abort?.();
      stored.entry.sourceStream.destroy();
      stored.entry.bufferStream.destroy();
    }
  };

  const put = (key: string, entry: WarmStreamEntry) => {
    const existing = map.get(key);
    if (existing) {
      destroyStored(key, existing, true);
    }
    while (map.size >= maxEntries) {
      const oldestKey = map.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = map.get(oldestKey);
      if (oldest) destroyStored(oldestKey, oldest, true);
      else map.delete(oldestKey);
    }
    let storedRef: StoredEntry | null = null;
    const onError = () => {
      if (storedRef) destroyStored(key, storedRef, true);
    };
    const onSourceClose = () => {
      if (!entry.sourceStream.readableEnded && storedRef) {
        destroyStored(key, storedRef, true);
      }
    };
    const onBufferClose = () => {
      if (storedRef) destroyStored(key, storedRef, true);
    };
    entry.sourceStream.once('error', onError);
    entry.sourceStream.once('close', onSourceClose);
    entry.bufferStream.once('error', onError);
    entry.bufferStream.once('close', onBufferClose);
    const cleanupListeners = () => {
      entry.sourceStream.off('error', onError);
      entry.sourceStream.off('close', onSourceClose);
      entry.bufferStream.off('error', onError);
      entry.bufferStream.off('close', onBufferClose);
    };
    const timer = timers.set(() => {
      if (storedRef) destroyStored(key, storedRef, true);
    }, ttlMs);
    const stored: StoredEntry = {
      entry,
      timer,
      disposed: false,
      cleanupListeners
    };
    storedRef = stored;
    map.set(key, stored);
  };

  const isEntryUnusable = (entry: WarmStreamEntry) =>
    entry.bufferStream.destroyed ||
    entry.bufferStream.readableEnded ||
    Boolean(entry.sourceStream.errored) ||
    (entry.sourceStream.destroyed && !entry.sourceStream.readableEnded);

  const take = (key: string): WarmStreamEntry | null => {
    const stored = map.get(key);
    if (!stored) return null;
    destroyStored(key, stored, false);
    if (isEntryUnusable(stored.entry)) {
      stored.entry.abort?.();
      stored.entry.sourceStream.destroy();
      stored.entry.bufferStream.destroy();
      return null;
    }
    return stored.entry;
  };

  const has = (key: string): boolean => {
    const stored = map.get(key);
    if (!stored) return false;
    if (isEntryUnusable(stored.entry)) {
      destroyStored(key, stored, true);
      return false;
    }
    return true;
  };

  const clear = () => {
    for (const [key, stored] of [...map.entries()]) {
      destroyStored(key, stored, true);
    }
  };

  return {
    put,
    take,
    has,
    clear,
    size: () => map.size
  };
};

type StreamProxyDependencies = {
  fetchCandidate?: typeof fetchCandidate;
  warmPoolTimers?: WarmPoolTimers;
};

export const createStreamHandler = (options: MediaRouteOptions, dependencies: StreamProxyDependencies = {}) => {
  const guard = createStreamGuard(options);
  const fetchCandidateImpl = dependencies.fetchCandidate ?? fetchCandidate;
  const warmPool = createWarmStreamPool({
    timers: dependencies.warmPoolTimers
  });
  const inFlightPrewarms = new Map<string, Promise<StreamRouteResult>>();
  // Read once: this is configuration, not per-request state, and a stream
  // handler that re-parsed env on every request would be measuring the wrong
  // thing under load.
  const foreignEgress = readForeignEgressConfig(process.env, proxyTimeoutMs(options));

  const connectUpstream = (
    target: URL,
    range: string | null,
    reqHeaders: Record<string, unknown>,
    proxyBase: string,
    abortSignal: AbortSignal
  ) =>
    guard.run(null, async () => {
      const headers: Record<string, string> = {
        'User-Agent': options.userAgent
      };
      if (range) {
        headers.Range = range;
      }

      let upstream: Response | null = null;
      let lastError: Error | null = null;
      const alreadyRelayed = isEgressHop(reqHeaders);
      const preferRelay = Boolean(foreignEgress && !alreadyRelayed && prefersForeignEgress(target));

      const fetchForeign = () => {
        if (!foreignEgress) return Promise.resolve(null);
        return fetchViaForeignEgress(
          foreignEgress,
          target,
          { headers },
          // Plain fetch, NOT fetchCandidate, and that is deliberate.
          //
          // fetchCandidate goes through the SSRF guard, which refuses private
          // addresses — correct for a station URL a listener supplied, and
          // wrong here: this hop's host comes only from
          // MEDIA_FOREIGN_EGRESS_BASE, is validated at parse time, and in the
          // deployed shape is 127.0.0.1, the local end of an SSH tunnel. The
          // guard was refusing our own relay, which is why every blocked
          // station still answered 502 with the fallback configured.
          //
          // Nothing user-supplied can move the host: the target URL is
          // encoded into a query parameter, and the far end applies its own
          // SSRF checks to it, because it is this same handler.
          async (url, init, timeoutMs) => {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), timeoutMs);
            try {
              return await fetch(url, { ...init, signal: AbortSignal.any([controller.signal, abortSignal]) });
            } finally {
              clearTimeout(timer);
            }
          }
        );
      };

      // These two HTTPS mounts returned a 200 AAC prefix of 24,007 bytes and
      // then stalled from RU, while the configured foreign path continued.
      // Keep this measured exception exact; it is not a general outage route.
      if (preferRelay) {
        upstream = await fetchForeign();
        if (abortSignal.aborted) {
          await upstream?.body?.cancel().catch(() => {});
          throw new Error('stream client disconnected');
        }
      }

      for (const candidate of fetchUrlCandidates(target)) {
        if (upstream) break;
        try {
          const response = await fetchCandidateImpl(
            candidate,
            { headers, signal: abortSignal },
            // The speculative https:// upgrade carries a SHORT deadline of its
            // own; only the real target is worth the full upstream timeout.
            proxyTimeoutMs(options)
          );
          if (!response.ok) {
            // Drain the abandoned body so its agent-disposal wrapper closes
            // the pinned socket; dead/redirecting stream URLs are common, and
            // a bare `continue` here leaks an Agent per failed candidate.
            await drainResponseBody(response);
            lastError = new Error(`Upstream ${response.status}`);
            continue;
          }
          upstream = response;
          break;
        } catch (error) {
          if (abortSignal.aborted) throw error;
          // A failed upgrade is remembered per host, so the next station on
          // that server starts at plain-HTTP speed instead of paying the probe
          // again.
          if (candidate.speculative) noteHttpsUpgradeFailure(candidate.url);
          lastError = error instanceof Error ? error : new Error('Upstream failed');
        }
      }

      if (!upstream && foreignEgress && !alreadyRelayed && !preferRelay) {
        // Every direct candidate failed. Before calling the station dead, ask
        // the host that is not behind this one's routing. Only a failure gets
        // here, so the common path never pays the second hop.
        const relayed = await fetchForeign();
        if (relayed) {
          upstream = relayed;
        }
      }

      if (!upstream) {
        throw lastError || new Error('Upstream failed');
      }

      const contentType = upstream.headers.get('content-type') || '';

      if (
        contentType.includes('application/vnd.apple.mpegurl') ||
        isManifestRequest(target)
      ) {
        const body = await upstream.text();
        return {
          kind: 'manifest',
          status: upstream.status,
          body: rewriteM3U8(body, target.toString(), proxyBase),
          cacheTtlMs: options.fetchCacheTtlMs || 5_000,
          contentType: 'application/vnd.apple.mpegurl'
        } satisfies StreamManifestResult;
      }

      if (!upstream.body) {
        return {
          kind: 'empty',
          status: 204,
          contentType: contentType || 'application/octet-stream'
        } satisfies StreamEmptyResult;
      }

      return {
        kind: 'stream',
        status: upstream.status,
        body: upstream.body,
        contentType: contentType || 'application/octet-stream',
        length: upstream.headers.get('content-length'),
        contentRange: upstream.headers.get('content-range'),
        acceptRanges: upstream.headers.get('accept-ranges')
      } satisfies StreamLiveResult;
    });

  const pipeLiveStreamToResponse = (res: express.Response, entry: WarmStreamEntry) => {
    res.status(entry.status);
    if (entry.length) res.setHeader('content-length', entry.length);
    if (entry.contentRange) res.setHeader('content-range', entry.contentRange);
    if (entry.acceptRanges) res.setHeader('accept-ranges', entry.acceptRanges);
    res.setHeader('content-type', entry.contentType);
    res.setHeader('cache-control', 'no-store');

    entry.bufferStream.on('error', () => {
      if (!res.writableEnded) {
        res.destroy();
      }
    });
    wireClientDisconnectTeardown(res, entry.sourceStream, entry.bufferStream);
    entry.bufferStream.pipe(res);

    // Stall watchdog: kill a half-open upstream (200 + headers, then silence)
    // that would otherwise leak its socket — fetchWithTimeout only bounds the
    // headers fetch. Wired AFTER pipe so adding the `data` listener doesn't
    // flip the source to flowing mode before pipe attaches.
    const stopStallWatch = wireStreamStallTimeout(
      entry.sourceStream,
      streamStallTimeoutMs(options),
      () => {
        if (entry.sourceStream.isPaused() || entry.bufferStream.writableLength > 0) {
          return true; // downstream backpressure, not an upstream stall — keep watching
        }
        entry.sourceStream.destroy(new Error('upstream stalled'));
        if (!res.writableEnded) res.destroy();
        return false;
      }
    );
    res.on('close', stopStallWatch);
  };

  return async (req: express.Request, res: express.Response) => {
    const parsed = await parseAndValidateHttpUrl(req.query.url);
    if ('error' in parsed) {
      sendJsonError(res, parsed.status, parsed.error);
      return;
    }

    const retryAfter = guard.checkRateLimit(req);
    if (retryAfter !== null) {
      res.setHeader('Retry-After', String(retryAfter));
      sendStreamFailure(res, 429, parsed.target, 'stream rate limit exceeded', {
        failureKind: 'rate-limited'
      });
      return;
    }

    const range = typeof req.headers.range === 'string' ? req.headers.range : null;
    const initialOpen = isInitialOpenRange(range);
    const isPrewarm = initialOpen && req.query.prewarm === '1';
    const streamKey = parsed.target.toString();
    const manifestKey = initialOpen && isManifestRequest(parsed.target) ? streamKey : null;
    const cachedManifest = manifestKey ? guard.getCached(manifestKey) : null;

    if (isPrewarm) {
      if (cachedManifest && cachedManifest.kind === 'manifest') {
        res.setHeader('cache-control', 'no-store');
        res.status(200).json({ ok: true, warm: true, kind: 'manifest', cached: true });
        return;
      }
      if (warmPool.has(streamKey)) {
        res.setHeader('cache-control', 'no-store');
        res.status(200).json({ ok: true, warm: true, kind: 'stream', cached: true });
        return;
      }
      let task = inFlightPrewarms.get(streamKey);
      if (!task) {
        const prewarmAbort = new AbortController();
        const proxyBase = process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
        const reqHeaders = { ...(req.headers as Record<string, unknown>) };
        task = connectUpstream(parsed.target, null, reqHeaders, proxyBase, prewarmAbort.signal)
          .then((result) => {
            if (manifestKey && result.kind === 'manifest') {
              guard.setCached(manifestKey, result, result.cacheTtlMs);
            } else if (result.kind === 'stream') {
              const bufferStream = new PassThrough({
                highWaterMark: WARM_STREAM_HIGH_WATER_MARK
              });
              const sourceStream = Readable.fromWeb(result.body as any);
              sourceStream.on('error', () => bufferStream.destroy());
              bufferStream.on('error', () => {});
              sourceStream.pipe(bufferStream);
              warmPool.put(streamKey, {
                status: result.status,
                contentType: result.contentType,
                length: result.length,
                contentRange: result.contentRange,
                acceptRanges: result.acceptRanges,
                sourceStream,
                bufferStream,
                abort: () => prewarmAbort.abort(new Error('warm stream disposed'))
              });
            }
            return result;
          })
          .finally(() => {
            if (inFlightPrewarms.get(streamKey) === task) {
              inFlightPrewarms.delete(streamKey);
            }
          });
        inFlightPrewarms.set(streamKey, task);
      }

      try {
        const result = await task;
        if (res.destroyed) return;
        res.setHeader('cache-control', 'no-store');
        res.status(200).json({ ok: true, warm: true, kind: result.kind, cached: false });
      } catch (error) {
        if (res.destroyed) return;
        if (error instanceof MediaOverloadError) {
          res.setHeader('Retry-After', String(error.retryAfterSec));
          sendStreamFailure(res, 503, parsed.target, error.message, {
            failureKind: 'overloaded'
          });
          return;
        }
        sendStreamFailure(
          res,
          502,
          parsed.target,
          error instanceof Error ? error.message : 'stream upstream failed'
        );
      }
      return;
    }

    if (cachedManifest && cachedManifest.kind === 'manifest') {
      res.status(cachedManifest.status);
      res.setHeader('content-type', cachedManifest.contentType);
      res.setHeader('cache-control', 'no-store');
      res.send(cachedManifest.body);
      return;
    }

    if (res.destroyed) return;

    if (initialOpen) {
      let warm = warmPool.take(streamKey);
      if (!warm) {
        const pendingPrewarm = inFlightPrewarms.get(streamKey);
        if (pendingPrewarm) {
          await Promise.race([
            pendingPrewarm.catch(() => null),
            new Promise<null>((resolve) => {
              res.once('close', () => resolve(null));
            })
          ]);
          if (res.destroyed) return;
          const freshManifest = manifestKey ? guard.getCached(manifestKey) : null;
          if (freshManifest && freshManifest.kind === 'manifest') {
            res.status(freshManifest.status);
            res.setHeader('content-type', freshManifest.contentType);
            res.setHeader('cache-control', 'no-store');
            res.send(freshManifest.body);
            return;
          }
          warm = warmPool.take(streamKey);
        }
      }
      if (warm) {
        pipeLiveStreamToResponse(res, warm);
        return;
      }
    }

    const clientAbort = new AbortController();
    const abortClient = () => clientAbort.abort(new Error('stream client disconnected'));
    res.once('close', abortClient);
    try {
      const proxyBase = process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
      // Each fetch belongs to this client's cancellation lifetime. Sharing an
      // in-flight manifest would let one disconnected client abort another's
      // response. Completed manifests still use the bounded cache above.
      const result = await connectUpstream(
        parsed.target,
        range,
        req.headers as Record<string, unknown>,
        proxyBase,
        clientAbort.signal
      );

      if (clientAbort.signal.aborted || res.destroyed) {
        if (result.kind === 'stream') await result.body.cancel().catch(() => {});
        return;
      }

      if (manifestKey && result.kind === 'manifest') {
        guard.setCached(manifestKey, result, result.cacheTtlMs);
      }

      if (result.kind === 'manifest') {
        res.status(result.status);
        res.setHeader('content-type', result.contentType);
        res.setHeader('cache-control', 'no-store');
        res.send(result.body);
        return;
      }

      if (result.kind === 'empty') {
        res.status(result.status);
        res.setHeader('content-type', result.contentType);
        res.end();
        return;
      }

      const bufferStream = new PassThrough({
        highWaterMark: 512 * 1024
      });
      const sourceStream = Readable.fromWeb(result.body as any);
      sourceStream.on('error', () => bufferStream.destroy());
      sourceStream.pipe(bufferStream);
      pipeLiveStreamToResponse(res, {
        status: result.status,
        contentType: result.contentType,
        length: result.length,
        contentRange: result.contentRange,
        acceptRanges: result.acceptRanges,
        sourceStream,
        bufferStream
      });
    } catch (error) {
      if (clientAbort.signal.aborted || res.destroyed) return;
      if (error instanceof MediaOverloadError) {
        res.setHeader('Retry-After', String(error.retryAfterSec));
        sendStreamFailure(res, 503, parsed.target, error.message, {
          failureKind: 'overloaded'
        });
        return;
      }
      sendStreamFailure(
        res,
        502,
        parsed.target,
        error instanceof Error ? error.message : 'stream upstream failed'
      );
    } finally {
      res.off('close', abortClient);
    }
  };
};

export const createImageHandler = (options: MediaRouteOptions) => {
  const guard = createImageGuard(options);

  return async (req: express.Request, res: express.Response) => {
    const parsed = await parseAndValidateHttpUrl(req.query.url);
    if ('error' in parsed) {
      sendJsonError(res, parsed.status, parsed.error);
      return;
    }

    const key = parsed.target.toString();
    const cached = guard.getCached(key);
    if (cached) {
      res.status(cached.status);
      res.setHeader('content-type', cached.contentType);
      res.setHeader('content-length', String(cached.body.byteLength));
      res.setHeader('cache-control', cached.cacheControl);
      if (cached.etag) res.setHeader('etag', cached.etag);
      if (cached.lastModified) res.setHeader('last-modified', cached.lastModified);
      if (cached.fallback) {
        res.setHeader('x-radioatlas-fallback', 'artwork-unavailable');
      }
      res.send(cached.body);
      return;
    }

    const retryAfter = guard.checkRateLimit(req);
    if (retryAfter !== null) {
      const fallback = toArtworkFallback(parsed.target, 'rate limit');
      res.setHeader('Retry-After', String(retryAfter));
      res.setHeader('x-radioatlas-fallback', 'artwork-rate-limited');
      res.status(fallback.status);
      res.setHeader('content-type', fallback.contentType);
      res.setHeader('content-length', String(fallback.body.byteLength));
      res.setHeader('cache-control', fallback.cacheControl);
      res.send(fallback.body);
      return;
    }

    try {
      const result = await guard.run(key, async () => {
        let upstream: Response | null = null;
        let lastError: Error | null = null;

        for (const candidate of fetchUrlCandidates(parsed.target)) {
          try {
            const response = await fetchCandidate(
              candidate,
              {
                headers: {
                  'User-Agent': options.userAgent,
                  Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8'
                }
              },
              proxyTimeoutMs(options)
            );
            if (!response.ok) {
              // Same leak as the stream loop: artwork URLs 404/redirect often,
              // so drain the discarded body to release the pinned Agent.
              await drainResponseBody(response);
              lastError = new Error(`Upstream ${response.status}`);
              continue;
            }
            upstream = response;
            break;
          } catch (error) {
            // A failed upgrade is remembered per host, so the next station on
            // that server starts at plain-HTTP speed instead of paying the probe
            // again.
            if (candidate.speculative) noteHttpsUpgradeFailure(candidate.url);
            lastError = error instanceof Error ? error : new Error('Upstream failed');
          }
        }

        if (!upstream) {
          return toArtworkFallback(parsed.target, lastError?.message || 'Artwork missing');
        }

        const contentType = upstream.headers.get('content-type') || '';
        if (!isImageContentType(contentType)) {
          return toArtworkFallback(parsed.target, 'Bad artwork');
        }

        const contentLength = Number(upstream.headers.get('content-length') || 0);
        if (Number.isFinite(contentLength) && contentLength > IMAGE_PROXY_MAX_BYTES) {
          return toArtworkFallback(parsed.target, 'Artwork too large');
        }

        let body: Buffer;
        try {
          // Stream with a hard byte cap instead of arrayBuffer(): a missing or
          // false content-length skips the pre-check above, and an unbounded
          // arrayBuffer() would buffer the whole (possibly huge) body into RAM
          // before any limit — one oversized ?url= could OOM the API.
          body = await readBytesWithLimit(upstream, IMAGE_PROXY_MAX_BYTES);
        } catch {
          return toArtworkFallback(parsed.target, 'Artwork too large');
        }
        if (!body.byteLength) {
          return toArtworkFallback(parsed.target, 'Artwork missing');
        }

        return {
          status: upstream.status,
          body,
          contentType: contentType || 'image/*',
          cacheControl:
            upstream.headers.get('cache-control') ||
            'public, max-age=21600, s-maxage=21600, stale-while-revalidate=86400',
          etag: upstream.headers.get('etag'),
          lastModified: upstream.headers.get('last-modified'),
          cacheTtlMs: IMAGE_CACHE_TTL_MS,
          fallback: false
        } satisfies ImageRouteResult;
      });

      guard.setCached(key, result, result.cacheTtlMs);
      res.status(result.status);
      res.setHeader('content-type', result.contentType);
      res.setHeader('content-length', String(result.body.byteLength));
      res.setHeader('cache-control', result.cacheControl);
      if (result.etag) res.setHeader('etag', result.etag);
      if (result.lastModified) res.setHeader('last-modified', result.lastModified);
      if (result.fallback) {
        res.setHeader('x-radioatlas-fallback', 'artwork-unavailable');
      }
      res.send(result.body);
    } catch (error) {
      const fallback =
        error instanceof MediaOverloadError
          ? toArtworkFallback(parsed.target, 'Busy')
          : toArtworkFallback(parsed.target, error instanceof Error ? error.message : 'Artwork missing');
      if (error instanceof MediaOverloadError) {
        res.setHeader('Retry-After', String(error.retryAfterSec));
      }
      res.setHeader(
        'x-radioatlas-fallback',
        error instanceof MediaOverloadError ? 'artwork-overloaded' : 'artwork-unavailable'
      );
      res.status(fallback.status);
      res.setHeader('content-type', fallback.contentType);
      res.setHeader('content-length', String(fallback.body.byteLength));
      res.setHeader('cache-control', fallback.cacheControl);
      res.send(fallback.body);
    }
  };
};

export const createFetchHandler = (options: MediaRouteOptions) => {
  const guard = new ProtectedMediaRoute<{
    status: number;
    body: string;
    cacheTtlMs: number;
    contentType: string | null;
  }>({
    routeName: 'fetch',
    maxConcurrency: options.fetchConcurrency || 6,
    sharedMaxConcurrency: options.sharedConcurrency || 8,
    rateLimitPerWindow: options.fetchRateLimitPerWindow || 180,
    rateLimitWindowMs: options.rateLimitWindowMs || 60_000
  });

  return async (req: express.Request, res: express.Response) => {
    const parsed = await parseAndValidateHttpUrl(req.query.url);
    if ('error' in parsed) {
      sendJsonError(res, parsed.status, parsed.error);
      return;
    }

    try {
      const key = parsed.target.toString();
      const cached = guard.getCached(key);
      if (cached) {
        res.status(cached.status);
        if (cached.contentType) res.setHeader('content-type', cached.contentType);
        res.send(cached.body);
        return;
      }

      const retryAfter = guard.checkRateLimit(req);
      if (retryAfter !== null) {
        res.setHeader('Retry-After', String(retryAfter));
        sendJsonError(res, 429, 'fetch rate limit exceeded');
        return;
      }

      const result = await guard.run(key, async () => {
        const { response, cleanup } = await fetchWithDeadline(
          key,
          {
            headers: { 'User-Agent': options.userAgent }
          },
          proxyTimeoutMs(options)
        );
        try {
          return {
            status: response.status,
            body: await readTextWithLimit(response, options.fetchResponseLimitBytes),
            cacheTtlMs: response.ok
              ? options.fetchCacheTtlMs || 5_000
              : options.fetchNegativeCacheTtlMs || 2_500,
            contentType: response.headers.get('content-type')
          };
        } finally {
          cleanup();
        }
      });

      guard.setCached(key, result, result.cacheTtlMs);
      res.status(result.status);
      if (result.contentType) res.setHeader('content-type', result.contentType);
      res.send(result.body);
    } catch (error) {
      if (error instanceof MediaOverloadError) {
        res.setHeader('Retry-After', String(error.retryAfterSec));
        sendJsonError(res, 503, error.message);
        return;
      }
      sendJsonError(res, 502, error instanceof Error ? error.message : 'Failed');
    }
  };
};

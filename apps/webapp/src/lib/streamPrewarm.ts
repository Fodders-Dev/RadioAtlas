import { getApiBase } from './apiBase';
import { buildCandidates, isHls } from './playbackTransport';
import { buildStationStreamTargets } from './stationStreams';
import type { StationLite } from '../types';

// Pre-warm the connection to the NEXT likely station(s) so a switch skips cold
// handshakes:
// 1. Direct candidate (`https://` origin): `<link rel="preconnect">` +
//    `<link rel="dns-prefetch">` warms DNS + TCP + TLS in the browser without
//    creating a second `<audio>` element.
// 2. Proxied candidate (`/api/stream?url=...`): when playback is already active,
//    a lightweight `?prewarm=1` request asks the server to establish and hold a
//    bounded (10s TTL, max 3) live upstream connection in `createWarmStreamPool`
//    so tapping Next hands off an already-flowing live stream with zero splice.

export type StationPrewarmTarget =
  | { kind: 'direct'; origin: string }
  | { kind: 'proxy'; prewarmUrl: string };

export type PrewarmOptions = {
  activePlayback?: boolean;
};

// Pure core: given the first playback candidate's URL and the page origin, return
// the foreign origin worth preconnecting, or null when it's same-origin (proxy) /
// unparseable. Kept pure so it's unit-testable without a DOM.
export const prewarmOriginFromCandidateUrl = (
  candidateUrl: string | null | undefined,
  pageOrigin: string
): string | null => {
  if (!candidateUrl) return null;
  try {
    const origin = new URL(candidateUrl, pageOrigin).origin;
    return origin === pageOrigin ? null : origin;
  } catch {
    return null;
  }
};

export const buildProxyPrewarmUrl = (
  candidateUrl: string | null | undefined,
  pageOrigin: string
): string | null => {
  if (!candidateUrl) return null;
  try {
    const parsed = new URL(candidateUrl, pageOrigin);
    if (!parsed.pathname.endsWith('/stream') || !parsed.searchParams.get('url')) {
      return null;
    }
    parsed.searchParams.set('prewarm', '1');
    return parsed.origin === pageOrigin
      ? `${parsed.pathname}${parsed.search}`
      : parsed.toString();
  } catch {
    return null;
  }
};

export const resolveStationPrewarmTarget = (
  station: StationLite | null | undefined,
  context?: { apiBase?: string; pageOrigin?: string }
): StationPrewarmTarget | null => {
  if (!station) return null;
  const pageOrigin =
    context?.pageOrigin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  if (!pageOrigin) return null;
  const apiBase = context?.apiBase ?? getApiBase();
  const targets = buildStationStreamTargets(station);
  const url = targets[0] || station.url_resolved;
  if (!url) return null;
  const plan = buildCandidates({ url, apiBase, apiAvailable: true });
  const firstCandidate = plan.candidates[0];
  if (!firstCandidate) return null;
  if (firstCandidate.mode === 'proxy') {
    const prewarmUrl = buildProxyPrewarmUrl(firstCandidate.url, pageOrigin);
    return prewarmUrl ? { kind: 'proxy', prewarmUrl } : null;
  }
  const origin = prewarmOriginFromCandidateUrl(firstCandidate.url, pageOrigin);
  return origin ? { kind: 'direct', origin } : null;
};

// Resolve the origin the browser will actually connect to for a station's FIRST
// candidate — mirrors the real play path (buildStationStreamTargets → buildCandidates
// with an optimistic apiAvailable so there's no health round-trip). null ⇒ nothing
// to preconnect directly (same-origin proxy or unresolvable).
export const resolvePrewarmOrigin = (station: StationLite): string | null => {
  if (typeof window === 'undefined') return null;
  const target = resolveStationPrewarmTarget(station);
  return target?.kind === 'direct' ? target.origin : null;
};

const PREWARM_ATTR = 'data-stream-prewarm';
const PROXY_PREWARM_COOLDOWN_MS = 8_000;
const MAX_DIRECT_PRECONNECT_ORIGINS = 3;
const MAX_PROXY_PREWARM_TARGETS = 1;
const recentProxyPrewarms = new Map<string, number>();
let hlsWarmupStarted = false;

const warmHlsChunk = () => {
  if (hlsWarmupStarted) return;
  hlsWarmupStarted = true;
  void import('hls.js').catch(() => {
    hlsWarmupStarted = false;
  });
};

export const resetPrewarmCooldownsForTesting = () => {
  recentProxyPrewarms.clear();
  hlsWarmupStarted = false;
};

const clearPrewarmLinks = (head: HTMLHeadElement) => {
  head.querySelectorAll(`link[${PREWARM_ATTR}]`).forEach((element) => element.remove());
};

const syncPreconnectOrigins = (head: HTMLHeadElement, origins: string[]) => {
  const uniqueOrigins = Array.from(new Set(origins)).slice(0, MAX_DIRECT_PRECONNECT_ORIGINS);
  if (uniqueOrigins.length === 0) {
    clearPrewarmLinks(head);
    return;
  }
  const existing = Array.from(
    head.querySelectorAll<HTMLLinkElement>(`link[rel="preconnect"][${PREWARM_ATTR}]`)
  )
    .map((el) => {
      try {
        return new URL(el.href).origin;
      } catch {
        return '';
      }
    })
    .filter(Boolean);

  if (
    existing.length === uniqueOrigins.length &&
    existing.every((origin, index) => origin === uniqueOrigins[index])
  ) {
    return;
  }

  clearPrewarmLinks(head);
  uniqueOrigins.forEach((origin, index) => {
    const preconnect = document.createElement('link');
    preconnect.rel = 'preconnect';
    preconnect.href = origin;
    preconnect.crossOrigin = 'anonymous';
    preconnect.setAttribute(PREWARM_ATTR, String(index + 1));
    head.appendChild(preconnect);

    const dnsPrefetch = document.createElement('link');
    dnsPrefetch.rel = 'dns-prefetch';
    dnsPrefetch.href = origin;
    dnsPrefetch.setAttribute(PREWARM_ATTR, String(index + 1));
    head.appendChild(dnsPrefetch);
  });
};

const triggerProxyPrewarm = (prewarmUrl: string) => {
  if (typeof fetch !== 'function') return;
  const now = Date.now();
  const lastAt = recentProxyPrewarms.get(prewarmUrl);
  if (lastAt !== undefined && now - lastAt < PROXY_PREWARM_COOLDOWN_MS) {
    return;
  }
  if (recentProxyPrewarms.size > 64) {
    for (const [key, ts] of recentProxyPrewarms.entries()) {
      if (now - ts >= PROXY_PREWARM_COOLDOWN_MS) {
        recentProxyPrewarms.delete(key);
      }
    }
  }
  recentProxyPrewarms.set(prewarmUrl, now);
  void fetch(prewarmUrl, {
    method: 'GET',
    cache: 'no-store',
    credentials: 'same-origin'
  }).catch(() => {
    // Best-effort prewarm; real playback runs its own candidate fallback chain.
  });
};

export const prewarmStations = (
  stations: ReadonlyArray<StationLite | null | undefined>,
  options?: PrewarmOptions
): void => {
  if (typeof document === 'undefined') return;
  const head = document.head;
  if (!head) return;

  const validStations = stations
    .filter((item): item is StationLite => Boolean(item))
    .slice(0, MAX_DIRECT_PRECONNECT_ORIGINS);
  if (validStations.length === 0) {
    clearPrewarmLinks(head);
    return;
  }

  const directOrigins: string[] = [];
  const proxyUrls: string[] = [];
  let shouldWarmHls = false;
  for (const station of validStations) {
    if (options?.activePlayback) {
      const targets = buildStationStreamTargets(station);
      const url = targets[0] || station.url_resolved;
      if (url && isHls(url)) {
        shouldWarmHls = true;
      }
    }
    const target = resolveStationPrewarmTarget(station);
    if (!target) continue;
    if (target.kind === 'direct') {
      directOrigins.push(target.origin);
    } else if (options?.activePlayback) {
      proxyUrls.push(target.prewarmUrl);
    }
  }

  if (shouldWarmHls) {
    warmHlsChunk();
  }
  syncPreconnectOrigins(head, directOrigins);
  for (const url of Array.from(new Set(proxyUrls)).slice(0, MAX_PROXY_PREWARM_TARGETS)) {
    triggerProxyPrewarm(url);
  }
};

// Backwards-compatible single-station helper.
export const prewarmStation = (
  station: StationLite | null | undefined,
  options?: PrewarmOptions
): void => {
  prewarmStations(station ? [station] : [], options);
};

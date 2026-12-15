import { describe, expect, it } from 'vitest';
import {
  buildProxyPrewarmUrl,
  prewarmOriginFromCandidateUrl,
  resolveStationPrewarmTarget
} from './streamPrewarm';
import {
  hasRecentDirectCandidateFailure,
  noteDirectCandidateFailure,
  reloadDirectCandidateFailureMemoryForTests,
  resetDirectCandidateFailureMemory
} from './playbackTransport';
import type { StationLite } from '../types';

const PAGE = 'https://radioatlas.ru';

describe('prewarmOriginFromCandidateUrl', () => {
  it('returns null for a same-origin proxy candidate (already warm)', () => {
    expect(
      prewarmOriginFromCandidateUrl('https://radioatlas.ru/api/stream?url=http%3A%2F%2Ffoo.mp3', PAGE)
    ).toBeNull();
  });

  it('returns the foreign origin for a direct stream (preconnect helps)', () => {
    expect(prewarmOriginFromCandidateUrl('https://miku.fm/listen/miku/mp3-320', PAGE)).toBe('https://miku.fm');
    expect(
      prewarmOriginFromCandidateUrl('https://spritelayerradio.com/listen/namkocom_radio/namkocom.mp3', PAGE)
    ).toBe('https://spritelayerradio.com');
  });

  it('returns null for empty, relative, or malformed input', () => {
    expect(prewarmOriginFromCandidateUrl('', PAGE)).toBeNull();
    expect(prewarmOriginFromCandidateUrl(null, PAGE)).toBeNull();
    expect(prewarmOriginFromCandidateUrl(undefined, PAGE)).toBeNull();
    expect(prewarmOriginFromCandidateUrl('/api/stream?url=x', PAGE)).toBeNull();
    expect(prewarmOriginFromCandidateUrl('http://[', PAGE)).toBeNull();
  });
});

describe('buildProxyPrewarmUrl & resolveStationPrewarmTarget', () => {
  it('appends prewarm=1 to relative and absolute /stream?url= candidates', () => {
    expect(
      buildProxyPrewarmUrl('/api/stream?url=http%3A%2F%2Fradio.test%3A8000%2Flive', PAGE)
    ).toBe('/api/stream?url=http%3A%2F%2Fradio.test%3A8000%2Flive&prewarm=1');
    expect(buildProxyPrewarmUrl('https://cdn.example.com/live.mp3', PAGE)).toBeNull();
  });

  it('classifies direct https MP3 streams as direct preconnect and http streams as proxy prewarm', () => {
    resetDirectCandidateFailureMemory();
    const directStation = {
      stationuuid: 'direct-1',
      name: 'Direct MP3',
      url: 'https://cdn.radio.test/live.mp3',
      url_resolved: 'https://cdn.radio.test/live.mp3'
    } as StationLite;
    expect(
      resolveStationPrewarmTarget(directStation, { apiBase: '/api', pageOrigin: PAGE })
    ).toEqual({
      kind: 'direct',
      origin: 'https://cdn.radio.test'
    });

    const httpStation = {
      stationuuid: 'http-1',
      name: 'HTTP Icecast',
      url: 'http://icecast.radio.test:8000/mount',
      url_resolved: 'http://icecast.radio.test:8000/mount'
    } as StationLite;
    expect(
      resolveStationPrewarmTarget(httpStation, { apiBase: '/api', pageOrigin: PAGE })
    ).toEqual({
      kind: 'proxy',
      prewarmUrl: '/api/stream?url=http%3A%2F%2Ficecast.radio.test%3A8000%2Fmount&prewarm=1'
    });
  });

  it('promotes a host with a recent direct candidate failure to proxy-first and proxy-prewarm', () => {
    resetDirectCandidateFailureMemory();
    const now = Date.now();
    const corsBlockedUrl = 'https://cors-blocked.radio.test/live.mp3';
    expect(hasRecentDirectCandidateFailure(corsBlockedUrl, now)).toBe(false);

    noteDirectCandidateFailure(corsBlockedUrl, now);
    expect(hasRecentDirectCandidateFailure(corsBlockedUrl, now + 1_000)).toBe(true);

    reloadDirectCandidateFailureMemoryForTests();
    expect(hasRecentDirectCandidateFailure(corsBlockedUrl, now + 2_000)).toBe(true);

    const station = {
      stationuuid: 'cors-1',
      name: 'CORS Radio',
      url: corsBlockedUrl,
      url_resolved: corsBlockedUrl
    } as StationLite;
    expect(
      resolveStationPrewarmTarget(station, { apiBase: '/api', pageOrigin: PAGE })
    ).toEqual({
      kind: 'proxy',
      prewarmUrl: `/api/stream?url=${encodeURIComponent(corsBlockedUrl)}&prewarm=1`
    });
    expect(hasRecentDirectCandidateFailure(corsBlockedUrl, now + 60 * 60 * 1000 + 1)).toBe(false);
    resetDirectCandidateFailureMemory();
  });
});

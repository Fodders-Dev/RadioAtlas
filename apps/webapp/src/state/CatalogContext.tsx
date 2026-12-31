import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react';
import type {
  CatalogAreaListResponse,
  CatalogAreaStationsResponse,
  CatalogPointsResponse,
  CatalogSearchResponse,
  CatalogSummary
} from '../domain/contracts';
import type { Station, StationLite } from '../types';
import { getApiBase } from '../lib/apiBase';
import {
  clearCatalogCacheStorage,
  readCatalogCache,
  writeCatalogCache
} from '../lib/catalogCache';
import {
  requestStationByIdWithRetry,
  STATION_BY_ID_RETRY_ATTEMPTS
} from '../lib/stationByIdRetry';
import { resolveCachedStation, shouldCacheStationLookup } from '../lib/stationCachePolicy';

type SearchStationsInput = {
  tagExact?: boolean;
  tags?: string[];
  relevance?: boolean;
  collectionRank?: boolean;
  q?: string;
  country?: string;
  language?: string;
  tag?: string;
  mood?: string;
  allowFallback?: boolean;
  continent?: string;
  limit?: number;
  cursor?: string | null;
  seed?: number;
};

type CatalogContextValue = {
  summary: CatalogSummary | null;
  summaryLoading: boolean;
  summaryError: string | null;
  refreshSummary: (
    seed?: number,
    options?: { forceNetwork?: boolean }
  ) => Promise<CatalogSummary | null>;
  searchStations: (input: SearchStationsInput) => Promise<CatalogSearchResponse>;
  fetchAreas: (zoomLevel: number) => Promise<CatalogAreaListResponse>;
  fetchPoints: () => Promise<CatalogPointsResponse>;
  fetchAreaStations: (
    areaId: string,
    options?: { limit?: number; cursor?: string | null }
  ) => Promise<CatalogAreaStationsResponse>;
  fetchStationById: (stationId: string) => Promise<StationLite | null>;
  rememberStations: (stations: Array<Station | StationLite>) => void;
  getStationById: (stationId: string) => StationLite | null;
  clearCatalogCache: () => void;
};

const CatalogContext = createContext<CatalogContextValue | null>(null);
const CATALOG_REQUEST_TIMEOUT_MS = 6000;
const SUMMARY_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const SEARCH_CACHE_TTL_MS = 30 * 60 * 1000;
const AREAS_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const AREA_STATIONS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const STATION_BY_ID_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
// v3 deliberately invalidates summaries written by the direct Radio Browser
// fallback. Older builds cached that reduced emergency payload for six hours,
// so one API cold start could leave discovery stuck on ~4k stations even after
// the primary catalog recovered.
const SUMMARY_CACHE_KEY = 'summary:v3';
const AREAS_CACHE_PREFIX = 'areas:v5';
// Bumped to v3 to invalidate every user's stale cache: schemaVersion 3
// of /catalog/points adds `state` and `name`, and we hit a regression
// where a transient empty 200 response got cached and stuck because
// fetchPoints would happily return a 0-item cache. Both are fixed
// going forward — the version bump pours fresh data on top.
// v4 (11.09.2026): schemaVersion 4 adds `genre`; without the bump every
// listener kept the day-old payload and the calm Globe drew neutral dots
// for 24 h after the deploy (seen on production).
// v5: optional cityLocation adds confirmed city-level positions. Invalidate
// both persistent and HTTP caches so existing listeners receive them now.
const POINTS_CACHE_KEY = 'points:v5';
const POINTS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MIN_GLOBE_MAPPED_STATIONS = 1400;
// Keep small emergency payloads from being persisted for 24 hours. This is a
// cache-write policy, not a validity rule: a correct fixture/catalog with two
// country-only stations is still usable by the map during this session.
const MIN_GLOBE_POINTS_ITEMS = 5000;

const loadFallbackCatalog = () => import('../lib/radioBrowserFallback');

const isFiniteCoordinate = (value: unknown, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

const isUsableCatalogPoint = (value: unknown): value is CatalogPointsResponse['items'][number] => {
  if (!value || typeof value !== 'object') return false;
  const point = value as Record<string, unknown>;
  if (typeof point.id !== 'string' || !point.id.trim()) return false;
  return typeof point.country === 'string';
};

const hasUsablePointRegion = (value: CatalogPointsResponse['items'][number]) => {
  if (value.country.trim()) return true;
  if (isFiniteCoordinate(value.lat, -90, 90) && isFiniteCoordinate(value.lon, -180, 180)) return true;
  const city = value.cityLocation;
  return Boolean(
    city &&
      isFiniteCoordinate(city.lat, -90, 90) &&
      isFiniteCoordinate(city.lon, -180, 180)
  );
};

const isUsablePointsResponse = (value: unknown): value is CatalogPointsResponse => {
  if (!value || typeof value !== 'object') return false;
  const response = value as Record<string, unknown>;
  const items = response.items;
  const mappedStations = response.mappedStations;
  const totalStations = response.totalStations;
  if (
    !Array.isArray(items) ||
    items.length === 0 ||
    typeof mappedStations !== 'number' ||
    typeof totalStations !== 'number' ||
    !Number.isInteger(mappedStations) ||
    !Number.isInteger(totalStations) ||
    mappedStations < 0 ||
    totalStations < items.length ||
    mappedStations > totalStations ||
    mappedStations > items.length
  ) {
    return false;
  }
  return items.every(isUsableCatalogPoint) && items.some(hasUsablePointRegion);
};

const toStationLite = (station: Station | StationLite): StationLite => ({
  stationuuid: station.stationuuid,
  name: station.name,
  url: 'url' in station ? station.url : undefined,
  url_resolved: station.url_resolved,
  homepage: station.homepage || '',
  favicon: station.favicon || '',
  country: station.country || '',
  state: station.state || '',
  tags: station.tags || '',
  geo_lat: station.geo_lat ?? null,
  geo_long: station.geo_long ?? null,
  stationArtwork: station.stationArtwork || null,
  isClaimed: station.isClaimed,
  isVerified: station.isVerified,
  promoted: station.promoted,
  description: station.description || null,
  websiteUrl: station.websiteUrl || null,
  scheduleNote: station.scheduleNote || null
});

const normalizeZoomBucket = (zoomLevel: number) => {
  if (zoomLevel >= 5) return '5';
  if (zoomLevel >= 3.5) return '4';
  if (zoomLevel >= 2.2) return '3';
  if (zoomLevel >= 1.4) return '2';
  return '1';
};

const collectSummaryStations = (summary: CatalogSummary) => [
  ...summary.catalogPool,
  ...summary.freshSignals,
  ...summary.searchLaunch,
  ...summary.sponsored,
  ...(summary.countrySpotlight?.stations || []),
  ...(summary.genreSpotlight?.stations || []),
  // T2.21 discovery-rail stations so they resolve for playback/details/library.
  ...(summary.trending || []),
  ...(summary.topVoted || []),
  ...(summary.aroundTheWorld?.stations || []),
  // T2.22 mood-rail stations.
  ...(summary.moodRails || []).flatMap((rail) => rail.stations)
];

const normalizeSearchCacheInput = (input: SearchStationsInput) => ({
  ...(input.tagExact ? { tagExact: true } : {}),
  ...(input.tags?.length ? { tags: input.tags.map((t) => t.trim().toLowerCase()).filter(Boolean) } : {}),
  ...(input.relevance ? { relevance: true } : {}),
  ...(input.collectionRank ? { collectionRank: true } : {}),
  q: input.q?.trim() || '',
  country: input.country?.trim() || '',
  language: input.language?.trim() || '',
  tag: input.tag?.trim() || '',
  mood: input.mood?.trim() || '',
  continent: input.continent?.trim() || '',
  limit: input.limit || 50,
  cursor: input.cursor || '',
  seed: input.seed || 0
});

const searchCacheKey = (input: SearchStationsInput) =>
  `search:v2:${JSON.stringify(normalizeSearchCacheInput(input))}`;

const areaStationsCacheKey = (
  areaId: string,
  options?: { limit?: number; cursor?: string | null }
) => `area-stations:v3:${areaId}:${options?.limit || 50}:${options?.cursor || ''}`;

const stationByIdCacheKey = (stationId: string) => `station:v1:${stationId}`;

const isFallbackAreaId = (areaId: string) => areaId.startsWith('fallback-bucket:');

const pickRicherAreaResponse = (
  primary: CatalogAreaListResponse,
  fallback: CatalogAreaListResponse
) => {
  if (fallback.mappedStations <= primary.mappedStations) return primary;
  return fallback;
};

export const CatalogProvider = ({ children }: { children: ReactNode }) => {
  const [summary, setSummary] = useState<CatalogSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const stationCacheRef = useRef(new Map<string, StationLite>());
  const areaCacheRef = useRef(new Map<string, CatalogAreaListResponse>());

  const requestJson = useCallback(async <T,>(path: string) => {
    const apiBase = getApiBase();
    if (!apiBase) {
      throw new Error('API base is not configured');
    }

    let response: Response;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), CATALOG_REQUEST_TIMEOUT_MS);
    try {
      response = await fetch(`${apiBase}${path}`, {
        headers: {
          Accept: 'application/json'
        },
        cache: 'no-store',
        signal: controller.signal
      });
    } catch {
      throw new Error('Catalog temporarily unavailable');
    } finally {
      window.clearTimeout(timeout);
    }

    const contentType = response.headers.get('content-type') || '';
    const rawPayload = await response.text();
    const trimmedPayload = rawPayload.trim();
    let payload: T | { error?: string } | null = null;

    if (trimmedPayload) {
      const looksLikeJson =
        contentType.includes('application/json') ||
        trimmedPayload.startsWith('{') ||
        trimmedPayload.startsWith('[');

      if (!looksLikeJson) {
        throw new Error('Catalog temporarily unavailable');
      }

      try {
        payload = JSON.parse(trimmedPayload) as T | { error?: string };
      } catch {
        throw new Error('Catalog temporarily unavailable');
      }
    }

    if (!response.ok) {
      // T_deeplink_resilience: carry the HTTP status on the error so callers can
      // distinguish a transient 5xx (retry) from a definitive 404 (don't). The
      // status is otherwise only embedded in the message string.
      const error = new Error(
        typeof payload === 'object' &&
          payload &&
          'error' in payload &&
          typeof payload.error === 'string'
          ? payload.error
          : response.status === 404
            ? 'Catalog temporarily unavailable'
            : `Catalog request failed (${response.status})`
      ) as Error & { status?: number };
      error.status = response.status;
      throw error;
    }

    if (payload === null) {
      throw new Error('Catalog temporarily unavailable');
    }

    // Past `response.ok` and the explicit error-envelope branch above, the
    // payload is the real `T`; the union-with-error shape is only used to
    // describe the raw bytes coming off the wire.
    return payload as T;
  }, []);

  const rememberStations = useCallback((stations: Array<Station | StationLite>) => {
    const cache = stationCacheRef.current;
    stations.forEach((station) => {
      if (!station?.stationuuid) return;
      cache.set(station.stationuuid, toStationLite(station));
    });
  }, []);

  const applySummary = useCallback(
    (nextSummary: CatalogSummary) => {
      rememberStations(collectSummaryStations(nextSummary));
      setSummary(nextSummary);
    },
    [rememberStations]
  );

  const fetchNetworkSummary = useCallback(
    async (seed: number) => {
      const nextSummary = await requestJson<CatalogSummary>(`/catalog/summary?seed=${seed}`);
      await writeCatalogCache(SUMMARY_CACHE_KEY, nextSummary, SUMMARY_CACHE_TTL_MS);
      return nextSummary;
    },
    [requestJson]
  );

  const refreshSummary = useCallback(
    async (seed = Date.now(), options?: { forceNetwork?: boolean }) => {
      setSummaryLoading(true);
      setSummaryError(null);
      if (!options?.forceNetwork) {
        const cached = await readCatalogCache<CatalogSummary>(SUMMARY_CACHE_KEY);
        if (cached) {
          applySummary(cached.payload);
          setSummaryLoading(false);
          void fetchNetworkSummary(seed)
            .then((nextSummary) => {
              applySummary(nextSummary);
              setSummaryError(null);
            })
            .catch(() => {
              // Cached summary is already usable; keep cold paint fast and quiet.
            });
          return cached.payload;
        }
      }

      try {
        const nextSummary = await fetchNetworkSummary(seed);
        applySummary(nextSummary);
        return nextSummary;
      } catch (error) {
        const staleSummary = await readCatalogCache<CatalogSummary>(SUMMARY_CACHE_KEY, {
          allowExpired: true
        });
        if (staleSummary) {
          applySummary(staleSummary.payload);
          setSummaryError(null);
          return staleSummary.payload;
        }

        try {
          const fallback = await loadFallbackCatalog();
          const fallbackSummary = await fallback.loadRadioBrowserFallbackSummary(seed);
          applySummary(fallbackSummary);
          setSummaryError(null);

          // The fallback is a fast, usable first paint, not a replacement for
          // RadioAtlas' richer catalog. Do not persist it under the primary
          // summary key. The request that just timed out may still be warming
          // the API process, so retry once in the background and self-heal this
          // session (and the six-hour cache) as soon as it is ready.
          void fetchNetworkSummary(seed)
            .then((primarySummary) => {
              applySummary(primarySummary);
              setSummaryError(null);
            })
            .catch(() => {
              // Keep the already-rendered emergency catalog. A future visit
              // retries the primary because the fallback was not cached.
            });
          return fallbackSummary;
        } catch {
          setSummaryError(error instanceof Error ? error.message : 'Catalog summary failed');
          return null;
        }
      } finally {
        setSummaryLoading(false);
      }
    },
    [applySummary, fetchNetworkSummary]
  );

  useEffect(() => {
    void refreshSummary();
  }, [refreshSummary]);

  const searchStations = useCallback(
    async (input: SearchStationsInput) => {
      const params = new URLSearchParams();
      if (input.q?.trim()) params.set('q', input.q.trim());
      if (input.country?.trim()) params.set('country', input.country.trim());
      if (input.language?.trim()) params.set('language', input.language.trim());
      if (input.tag?.trim()) params.set('tag', input.tag.trim());
      if (input.tagExact) params.set('tagExact', '1');
      if (input.tags?.length) params.set('tags', input.tags.map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 8).join(','));
      if (input.relevance) params.set('relevance', '1');
      if (input.collectionRank) params.set('collectionRank', '1');
      if (input.mood?.trim()) params.set('mood', input.mood.trim());
      if (input.continent?.trim()) params.set('continent', input.continent.trim());
      params.set('limit', String(input.limit || 50));
      if (input.cursor) params.set('cursor', input.cursor);
      if (input.seed) params.set('seed', String(input.seed));
      const cacheKey = searchCacheKey(input);
      const cached = await readCatalogCache<CatalogSearchResponse>(cacheKey);
      if (cached) {
        rememberStations(cached.payload.items);
        return cached.payload;
      }

      let response: CatalogSearchResponse;
      try {
        response = await requestJson<CatalogSearchResponse>(`/catalog/search?${params.toString()}`);
        await writeCatalogCache(cacheKey, response, SEARCH_CACHE_TTL_MS);
      } catch (error) {
        const stale = await readCatalogCache<CatalogSearchResponse>(cacheKey, { allowExpired: true });
        if (stale) {
          response = stale.payload;
        } else {
          // Home exploration stays paginated; the legacy fallback has no mood filter.
          if (input.allowFallback === false || input.mood || input.tagExact) throw error;
          const fallback = await loadFallbackCatalog();
          response = await fallback.searchRadioBrowserFallback(input);
          await writeCatalogCache(cacheKey, response, SEARCH_CACHE_TTL_MS);
        }
      }
      rememberStations(response.items);
      return response;
    },
    [rememberStations, requestJson]
  );

  const fetchAreas = useCallback(
    async (zoomLevel: number) => {
      const bucket = normalizeZoomBucket(zoomLevel);
      const cached = areaCacheRef.current.get(bucket);
      if (cached) {
        return cached;
      }
      const cacheKey = `${AREAS_CACHE_PREFIX}:${bucket}`;
      const cachedStorage = await readCatalogCache<CatalogAreaListResponse>(cacheKey);
      if (cachedStorage) {
        areaCacheRef.current.set(bucket, cachedStorage.payload);
        return cachedStorage.payload;
      }

      let response: CatalogAreaListResponse;
      try {
        response = await requestJson<CatalogAreaListResponse>(`/catalog/areas?zoom=${bucket}`);
        if (response.mappedStations < MIN_GLOBE_MAPPED_STATIONS) {
          try {
            const fallback = await loadFallbackCatalog();
            const fallbackResponse = await fallback.listRadioBrowserFallbackAreas(zoomLevel);
            response = pickRicherAreaResponse(response, fallbackResponse);
          } catch {
            // Keep the API result if the enrichment path is unavailable.
          }
        }
        await writeCatalogCache(cacheKey, response, AREAS_CACHE_TTL_MS);
      } catch {
        const stale = await readCatalogCache<CatalogAreaListResponse>(cacheKey, { allowExpired: true });
        if (stale) {
          response = stale.payload;
        } else {
          const fallback = await loadFallbackCatalog();
          response = await fallback.listRadioBrowserFallbackAreas(zoomLevel);
          await writeCatalogCache(cacheKey, response, AREAS_CACHE_TTL_MS);
        }
      }
      areaCacheRef.current.set(bucket, response);
      return response;
    },
    [requestJson]
  );

  const fetchPoints = useCallback(async () => {
    // Read once with allowExpired so a good expired snapshot survives long
    // enough to cover an invalid 200 or a failed fallback. A normal read would
    // delete that entry before the recovery branch could inspect it.
    const cached = await readCatalogCache<CatalogPointsResponse>(POINTS_CACHE_KEY, {
      allowExpired: true
    });
    const cachedPayload = cached && isUsablePointsResponse(cached.payload) ? cached.payload : null;
    const cachedIsFresh = cached !== null && cached.expiresAt > Date.now();
    if (cachedPayload && cachedIsFresh) return cachedPayload;

    try {
      const response = await requestJson<unknown>('/catalog/points?schema=5');
      if (!isUsablePointsResponse(response)) {
        throw new Error('Catalog points payload is invalid');
      }
      // Valid small responses serve the current session, but only the full
      // catalogue earns a 24 h cache entry; this avoids pinning a temporary
      // fallback while keeping small fixtures and country-only data usable.
      if (response.items.length >= MIN_GLOBE_POINTS_ITEMS) {
        await writeCatalogCache(POINTS_CACHE_KEY, response, POINTS_CACHE_TTL_MS);
      }
      return response;
    } catch {
      if (cachedPayload) return cachedPayload;
      const fallback = await loadFallbackCatalog();
      const response = await fallback.listRadioBrowserFallbackPoints();
      if (!isUsablePointsResponse(response)) {
        throw new Error('Fallback points payload is invalid');
      }
      if (response.items.length >= MIN_GLOBE_POINTS_ITEMS) {
        await writeCatalogCache(POINTS_CACHE_KEY, response, POINTS_CACHE_TTL_MS);
      }
      return response;
    }
  }, [requestJson]);

  const fetchAreaStations = useCallback(
    async (areaId: string, options?: { limit?: number; cursor?: string | null }) => {
      const params = new URLSearchParams();
      params.set('limit', String(options?.limit || 50));
      if (options?.cursor) params.set('cursor', options.cursor);
      const cacheKey = areaStationsCacheKey(areaId, options);
      const cached = await readCatalogCache<CatalogAreaStationsResponse>(cacheKey);
      if (cached) {
        rememberStations(cached.payload.items);
        return cached.payload;
      }

      let response: CatalogAreaStationsResponse;
      try {
        if (isFallbackAreaId(areaId)) {
          const fallback = await loadFallbackCatalog();
          response = await fallback.listRadioBrowserFallbackAreaStations(areaId, options);
        } else {
          response = await requestJson<CatalogAreaStationsResponse>(
            `/catalog/areas/${encodeURIComponent(areaId)}/stations?${params.toString()}`
          );
        }
        await writeCatalogCache(cacheKey, response, AREA_STATIONS_CACHE_TTL_MS);
      } catch {
        const stale = await readCatalogCache<CatalogAreaStationsResponse>(cacheKey, {
          allowExpired: true
        });
        if (stale) {
          response = stale.payload;
        } else {
          const fallback = await loadFallbackCatalog();
          response = await fallback.listRadioBrowserFallbackAreaStations(areaId, options);
          await writeCatalogCache(cacheKey, response, AREA_STATIONS_CACHE_TTL_MS);
        }
      }
      rememberStations(response.items);
      return response;
    },
    [rememberStations, requestJson]
  );

  const fetchStationById = useCallback(
    async (stationId: string) => {
      const cached = stationCacheRef.current.get(stationId);
      if (cached) {
        return cached;
      }
      const cacheKey = stationByIdCacheKey(stationId);
      const cachedStorage = await readCatalogCache<StationLite | null>(cacheKey);
      // A non-null cached station is a real hit. A cached EMPTY payload (a null
      // poisoned in by an older build during a transient cold-boot 5xx) is
      // treated as a MISS so we re-request and self-heal instead of returning
      // "not found" for 24h.
      const resolvedCached = resolveCachedStation(cachedStorage);
      if (resolvedCached) {
        rememberStations([resolvedCached]);
        return resolvedCached;
      }

      let item: StationLite | null = null;
      try {
        // Retry the by-id lookup on EVERY playback (globe/rail/search tap, not
        // just deep links): a cold-boot 502/503 is transient and clears once the
        // catalog finishes parsing — the retry (1s→2s→4s) rides it out before we
        // fall back. 404 still fails fast (a real not-found).
        item = await requestStationByIdWithRetry(
          (path) => requestJson<{ item: StationLite | null }>(path),
          stationId,
          { attempts: STATION_BY_ID_RETRY_ATTEMPTS }
        );
        // NEVER cache a null — a transient miss must not poison the 24h cache.
        if (shouldCacheStationLookup(item)) {
          await writeCatalogCache(cacheKey, item, STATION_BY_ID_CACHE_TTL_MS);
        }
      } catch {
        const stale = await readCatalogCache<StationLite | null>(cacheKey, { allowExpired: true });
        if (stale?.payload) {
          item = stale.payload;
        } else {
          const fallback = await loadFallbackCatalog();
          item = await fallback.fetchRadioBrowserFallbackStationById(stationId);
          // Same rule on the fallback path — don't cache a null result.
          if (shouldCacheStationLookup(item)) {
            await writeCatalogCache(cacheKey, item, STATION_BY_ID_CACHE_TTL_MS);
          }
        }
      }
      if (item) {
        rememberStations([item]);
      }
      return item;
    },
    [rememberStations, requestJson]
  );

  const getStationById = useCallback((stationId: string) => {
    return stationCacheRef.current.get(stationId) || null;
  }, []);

  const clearCatalogCache = useCallback(() => {
    setSummary(null);
    setSummaryError(null);
    setSummaryLoading(false);
    stationCacheRef.current.clear();
    areaCacheRef.current.clear();
    void clearCatalogCacheStorage();
  }, []);

  const value = useMemo<CatalogContextValue>(
    () => ({
      summary,
      summaryLoading,
      summaryError,
      refreshSummary,
      searchStations,
      fetchAreas,
      fetchPoints,
      fetchAreaStations,
      fetchStationById,
      rememberStations,
      getStationById,
      clearCatalogCache
    }),
    [
      clearCatalogCache,
      fetchAreaStations,
      fetchAreas,
      fetchPoints,
      fetchStationById,
      getStationById,
      refreshSummary,
      rememberStations,
      searchStations,
      summary,
      summaryError,
      summaryLoading
    ]
  );

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
};

export const useCatalog = () => {
  const context = useContext(CatalogContext);
  if (!context) {
    throw new Error('useCatalog must be used inside CatalogProvider');
  }
  return context;
};

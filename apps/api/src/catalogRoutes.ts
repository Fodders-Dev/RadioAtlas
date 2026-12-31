import type express from 'express';
import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'node:zlib';
import { stationStoryResolver } from './catalog/stationStory.js';
import {
  createCatalogService,
  MOOD_DEFINITIONS,
  normalizeCatalogText,
  normalizeQuery,
  parseCursor,
  parseLimit,
  type CatalogDependencies
} from './catalog/service.js';
import type { StationStory } from './catalog/stationStory.js';

const MIN_COMPRESS_BYTES = 2048;

type EncodedJson = {
  raw: Buffer;
  br: Buffer | null;
  gz: Buffer | null;
};

const encodeJsonPayload = (payload: unknown, brotliQuality: number): EncodedJson => {
  const raw = Buffer.from(JSON.stringify(payload), 'utf8');
  if (raw.byteLength < MIN_COMPRESS_BYTES) {
    return { raw, br: null, gz: null };
  }
  const br = brotliCompressSync(raw, {
    params: { [zlibConstants.BROTLI_PARAM_QUALITY]: brotliQuality }
  });
  const gz = gzipSync(raw, { level: 6 });
  return {
    raw,
    br: br.byteLength < raw.byteLength ? br : null,
    gz: gz.byteLength < raw.byteLength ? gz : null
  };
};

const sendCompressedJson = (
  req: express.Request,
  res: express.Response,
  payload: unknown,
  options?: { encoded?: EncodedJson; brotliQuality?: number }
) => {
  const encoded = options?.encoded ?? encodeJsonPayload(payload, options?.brotliQuality ?? 4);
  const acceptEncoding = String(req.headers['accept-encoding'] || '').toLowerCase();
  res.set('Content-Type', 'application/json; charset=utf-8');
  res.vary('Accept-Encoding');
  if (encoded.br && acceptEncoding.includes('br')) {
    res.set('Content-Encoding', 'br');
    res.set('Content-Length', String(encoded.br.byteLength));
    res.send(encoded.br);
    return;
  }
  if (encoded.gz && acceptEncoding.includes('gzip')) {
    res.set('Content-Encoding', 'gzip');
    res.set('Content-Length', String(encoded.gz.byteLength));
    res.send(encoded.gz);
    return;
  }
  res.set('Content-Length', String(encoded.raw.byteLength));
  res.send(encoded.raw);
};

type CatalogRouteDependencies = CatalogDependencies & {
  stationStory?: { resolve: (station: { homepage: string; url: string; url_resolved: string }) => Promise<StationStory | null> };
};

export const registerCatalogRoutes = (
  app: express.Express,
  dependencies: CatalogRouteDependencies
) => {
  const catalog = createCatalogService(dependencies);
  const storyResolver = dependencies.stationStory || stationStoryResolver;
  let cachedPoints: { source: unknown; encoded: EncodedJson } | null = null;
  const parseSeed = (value: unknown) => {
    if (typeof value !== 'string') return Date.now();
    const parsed = Math.floor(Number(value));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : Date.now();
  };

  // The bare GET /catalog route used to JSON.stringify the full ~32 MB
  // catalog onto the response in one shot, blocking the event loop and
  // serving as a free DoS amplifier. No webapp / bot / script path ever
  // called it - the audit and code-review (T0.6) confirmed it was dead
  // but dangerous. Removed deliberately. Use the paginated
  // /catalog/summary, /catalog/search, /catalog/areas, /catalog/points,
  // /catalog/areas/:id/stations and /catalog/stations/:id surfaces
  // instead. The catalog.getCatalog method on the service object stays
  // intact because every other route still composes its response on top
  // of it internally.

  app.get('/catalog/summary', async (req, res) => {
    try {
      const seed = parseSeed(req.query.seed);
      sendCompressedJson(req, res, await catalog.getSummary(seed));
    } catch (error) {
      res.status(502).json({ error: error instanceof Error ? error.message : 'Catalog summary failed' });
    }
  });

  app.get('/catalog/search', async (req, res) => {
    try {
      const mood = typeof req.query.mood === 'string' ? req.query.mood : '';
      if (req.query.mood !== undefined && !MOOD_DEFINITIONS.some(item => item.id === mood)) {
        res.status(400).json({ error: 'Unknown catalog mood' });
        return;
      }
      const rawTagsParam = typeof req.query.tags === 'string' ? req.query.tags : '';
      const tagAliases = rawTagsParam
        ? rawTagsParam
            .split(',')
            .map((part) => part.trim().toLowerCase())
            .filter((part) => part.length > 0 && part.length <= 32)
            .slice(0, 8)
        : undefined;
      sendCompressedJson(
        req,
        res,
        await catalog.search({
          mood,
          q: normalizeQuery(req.query.q),
          country: normalizeCatalogText(req.query.country),
          language: normalizeCatalogText(req.query.language),
          tag: normalizeQuery(req.query.tag),
          tagExact: req.query.tagExact === '1',
          tagAliases: tagAliases?.length ? tagAliases : undefined,
          relevance: req.query.relevance === '1',
          collectionRank: req.query.collectionRank === '1',
          continent: typeof req.query.continent === 'string' ? req.query.continent : '',
          limit: parseLimit(req.query.limit, 50),
          cursor: parseCursor(req.query.cursor),
          seed: parseSeed(req.query.seed)
        })
      );
    } catch (error) {
      res.status(502).json({ error: error instanceof Error ? error.message : 'Catalog search failed' });
    }
  });

  app.get('/catalog/areas', async (req, res) => {
    try {
      const zoom = typeof req.query.zoom === 'string' ? Number(req.query.zoom) || 1 : 1;
      sendCompressedJson(req, res, await catalog.listAreas(zoom));
    } catch (error) {
      res.status(502).json({ error: error instanceof Error ? error.message : 'Catalog areas failed' });
    }
  });

  app.get('/catalog/points', async (req, res) => {
    try {
      const payload = await catalog.listPoints();
      if (!cachedPoints || cachedPoints.source !== payload) {
        cachedPoints = { source: payload, encoded: encodeJsonPayload(payload, 5) };
      }
      res.set('Cache-Control', 'public, max-age=600');
      sendCompressedJson(req, res, payload, { encoded: cachedPoints.encoded });
    } catch (error) {
      res.status(502).json({ error: error instanceof Error ? error.message : 'Catalog points failed' });
    }
  });

  app.get('/catalog/areas/:id/stations', async (req, res) => {
    try {
      res.json(
        await catalog.listAreaStations(
          req.params.id,
          parseLimit(req.query.limit, 50),
          parseCursor(req.query.cursor)
        )
      );
    } catch (error) {
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Catalog area stations failed'
      });
    }
  });

  app.get('/catalog/stations/:id', async (req, res) => {
    try {
      res.json({ item: await catalog.getStationById(req.params.id) });
    } catch (error) {
      res.status(502).json({ error: error instanceof Error ? error.message : 'Catalog station failed' });
    }
  });

  app.get('/catalog/stations/:id/story', async (req, res) => {
    try {
      const station = await catalog.getStationById(req.params.id);
      if (!station) {
        res.status(404).json({ error: 'Station not found' });
        return;
      }
      const story = await storyResolver.resolve(station);
      res.set('Cache-Control', story ? 'public, max-age=300' : 'public, max-age=60');
      res.json({ story });
    } catch {
      // Editorial metadata is an optional enrichment. Catalog lookup errors
      // are still surfaced, while provider errors resolve as story:null.
      res.status(502).json({ error: 'Catalog station story failed' });
    }
  });

  // T_api_bootwarm: hand the service back so index.ts can prime the profiled
  // 'full' catalog at boot (backward-compatible — existing callers ignore it).
  return catalog;
};

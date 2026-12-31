import { useEffect, useRef, useState } from 'react';
import type { StationLite } from '../types';
import { useCatalog } from '../state/CatalogContext';
import { useLibrary } from '../state/RadioContext';
import { useLocale } from '../state/LocaleContext';
import { StationArtwork } from '../components/StationArtwork';
import { localizedCountry } from '../lib/countryName';
import { formatLocalizedStationTags, isMusicShowcaseStation } from '../lib/musicShowcaseFilter';
import { normalizeStationName } from '../lib/stationUtils';

type Props = {
  cache: Map<string, ShelfSnapshot>;
  query: { country?: string; tag?: string; tags?: string[]; mood?: string; tagExact?: boolean; relevance?: boolean; collectionRank?: boolean };
  initial: StationLite[];
  excludeIds?: ReadonlySet<string>;
  source: string;
  onPlay: (station: StationLite, playlist: StationLite[], source: string) => void;
  rows?: boolean;
};

export type ShelfSnapshot = { items: StationLite[]; cursor: string | null | undefined; total: number | null; seed: number; scrollLeft: number };

// Parent keys this by filter. A late response cannot enter another country's shelf.
export function CalmCatalogShelf({ query, initial, excludeIds, source, onPlay, rows = false, cache, autoLoad = false }: Props & { autoLoad?: boolean }) {
  const { searchStations } = useCatalog();
  const { isStationHiddenFromRecommendations } = useLibrary();
  const { t, locale } = useLocale();
  const focusTags = query.tags?.length ? query.tags : query.tag ? [query.tag] : undefined;
  const cacheKey = JSON.stringify(query);
  const [snapshot] = useState(() => cache.get(cacheKey));
  const [items, setItems] = useState(() => snapshot?.items || initial.slice(0, rows ? 6 : 12));
  const [cursor, setCursor] = useState<string | null | undefined>(snapshot?.cursor);
  const [total, setTotal] = useState<number | null>(snapshot?.total ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [seed] = useState(() => snapshot?.seed || Date.now());
  const alive = useRef(true);
  const busy = useRef(false);
  const list = useRef<HTMLDivElement>(null);
  const scrollLeft = useRef(snapshot?.scrollLeft || 0);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  // A shelf opened with nothing loaded (a country with no located stations)
  // fetches its first page itself instead of showing an empty state under a
  // button; a shelf with picks still waits for «Ещё станции».
  useEffect(() => {
    if (autoLoad && items.length === 0 && cursor === undefined) void loadMore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { list.current?.scrollTo({ left: snapshot?.scrollLeft || 0 }); }, [snapshot]);
  useEffect(() => {
    return () => { cache.set(cacheKey, { items, cursor, total, seed, scrollLeft: scrollLeft.current }); };
  }, [cache, cacheKey, items, cursor, total, seed]);

  const loadMore = async () => {
    if (busy.current || cursor === null) return;
    busy.current = true; setLoading(true); setError(false);
    try {
      const result = await searchStations({ ...query, limit: 30, cursor, seed, allowFallback: false });
      if (!alive.current) return;
      setItems(previous => [...new Map([
        ...(cursor === undefined ? [] : previous), ...result.items
      ].map(station => [station.stationuuid, station])).values()]);
      setTotal(result.total); setCursor(result.nextCursor);
      if (cursor === undefined) list.current?.scrollTo({ left: 0 });
    } catch {
      if (alive.current) setError(true);
    } finally {
      busy.current = false;
      if (alive.current) setLoading(false);
    }
  };
  const baseVisible = items.filter(station =>
    station.lastcheckok !== 0 &&
    !isStationHiddenFromRecommendations(station.stationuuid) &&
    !excludeIds?.has(station.stationuuid)
  );
  const curatedVisible = (query.tag || query.tags?.length || query.mood) ? baseVisible.filter((s) => isMusicShowcaseStation(s)) : baseVisible;
  const visible = curatedVisible.length ? curatedVisible : baseVisible;
  const formatShelfLocation = (station: StationLite) =>
    [station.state?.trim(), localizedCountry(station, locale)].filter(Boolean).join(', ');

  return <div className="calm-catalog-shelf" data-catalog-query={query.country || query.mood || query.tag}>
    <div ref={list} onScroll={event => { scrollLeft.current = event.currentTarget.scrollLeft; }} className={rows ? 'calm-destinations' : 'calm-station-shelf'} aria-busy={loading}>
      {visible.map((station, index) => rows ?
        <button className="calm-destination" key={station.stationuuid} data-discovery-station={station.stationuuid} onClick={() => onPlay(station, visible, source)}>
          <span className="calm-station-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span><StationArtwork station={station} size="sm" />
          <span><strong>{normalizeStationName(station.name)}</strong><small>{formatShelfLocation(station)}</small><em>{formatLocalizedStationTags(station.tags, locale, 3, station.name, focusTags).join(' · ')}</em></span><i aria-hidden="true">▶</i>
        </button> :
        <button key={station.stationuuid} className="calm-station-tile" data-shelf-station={station.stationuuid} onClick={() => onPlay(station, visible, source)}>
          <div><StationArtwork station={station} size="sm" /><i aria-hidden="true">▶</i></div><strong>{normalizeStationName(station.name)}</strong><small>{formatShelfLocation(station)}</small>
        </button>)}
    </div>
    <div className="calm-shelf-footer">
      <span role="status">{error ? t('calm.loadError') : total !== null ? t('calm.catalogTotal', { count: total }) : t('calm.catalogPreview')}</span>
      {cursor !== null && <button className="calm-more" aria-disabled={loading} onClick={() => void loadMore()}>{t(loading ? 'calm.loading' : error ? 'calm.retry' : 'calm.moreStations')} <span aria-hidden="true">{rows ? '↓' : '→'}</span></button>}
    </div>
    {!loading && !visible.length && <p className="calm-empty">{t('calm.emptySelection')}</p>}
  </div>;
}

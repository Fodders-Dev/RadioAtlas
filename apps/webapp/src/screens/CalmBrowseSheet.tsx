import { useEffect, useMemo, useRef } from 'react';
import type { StationLite } from '../types';
import { useLocale } from '../state/LocaleContext';
import { CalmCatalogShelf, type ShelfSnapshot } from './CalmCatalogShelf';
import { CalmPoster } from './CalmPoster';
import type { PosterArt } from './calmStories';
import { isMusicShowcaseStation } from '../lib/musicShowcaseFilter';
import { CalmStationRow } from './CalmStationRow';

// A story or a country opened as a sheet: concise title, immediate playable
// starters, then the SAME query paged from the full catalogue («Ещё станции»).
// Browsing never plays; ▶ on a row does.
export function CalmBrowseSheet({ title, kicker, copy, art, word, query, picks, queue, cache, source, onPlay, onSource, onClose }: {
  title: string; kicker?: string; copy?: string; art?: PosterArt; word?: string;
  query: { country?: string; tag?: string; tags?: string[]; mood?: string; tagExact?: boolean; relevance?: boolean; collectionRank?: boolean };
  picks: StationLite[]; queue?: StationLite[]; cache: Map<string, ShelfSnapshot>; source: string;
  onPlay: (station: StationLite, playlist: StationLite[], source: string) => void;
  onSource: (station: StationLite) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { t } = useLocale();
  useEffect(() => { dialog.current?.showModal(); }, []);
  const isGenreQuery = Boolean(query.tag || query.tags?.length);
  const curatedPicks = (isGenreQuery || query.mood) ? picks.filter((s) => isMusicShowcaseStation(s)) : picks;
  const effectivePicks = curatedPicks.length ? curatedPicks : picks;
  const starters = effectivePicks.slice(0, 3);
  const starterIds = useMemo(() => new Set(starters.map((s) => s.stationuuid)), [starters]);
  const focusTags = query.tags?.length ? query.tags : query.tag ? [query.tag] : undefined;
  const showKicker = Boolean(kicker && kicker.trim().toLowerCase() !== title.trim().toLowerCase() && !isGenreQuery);
  return <dialog ref={dialog} className="calm-sheet calm-browse-sheet" aria-labelledby="calm-browse-title" onClose={onClose} data-calm-browse={query.country || query.mood || query.tag}>
    <div className="calm-sheet-handle" aria-hidden="true" />
    <div className="calm-sheet-head"><div>{showKicker && <span className="calm-eyebrow">{kicker}</span>}<h2 id="calm-browse-title">{title}</h2></div><button className="calm-icon" onClick={() => dialog.current?.close()} aria-label={t('common.close')}>×</button></div>
    {art && !isGenreQuery && <CalmPoster art={art} word={word} />}
    {copy && !isGenreQuery && <p className="calm-browse-copy">{copy}</p>}
    {starters.length > 0 && <div className="calm-rows">{starters.map((station) => <CalmStationRow key={station.stationuuid} station={station} focusTags={focusTags} onPlay={() => onPlay(station, queue?.length ? queue : starters, source)} onOpen={() => onSource(station)} />)}</div>}
    <CalmCatalogShelf cache={cache} query={query} initial={effectivePicks.slice(3)} excludeIds={starterIds} source={source} onPlay={onPlay} rows autoLoad={effectivePicks.length === 0} />
  </dialog>;
}

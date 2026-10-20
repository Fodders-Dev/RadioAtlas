import type { UserCollection } from '../domain/contracts';
import type { TrackHistoryItem } from '../state/radio/types';
import type { StationLite } from '../types';
import { normalizeStationName, stationLocation } from '../lib/stationUtils';
import type { LibrarySearchSource, PersonalLibrarySearchEntry } from '../lib/librarySearch';
import { useLocale } from '../state/LocaleContext';
import './LibrarySearchResults.css';

type Props = {
  results: PersonalLibrarySearchEntry[];
  query: string;
  emptyLibrary: boolean;
  stationSourceLabel: (source: LibrarySearchSource) => string;
  onSelectStation: (station: StationLite) => void;
  onSelectFind: (find: TrackHistoryItem) => void;
  onSelectPlaylist: (collection: UserCollection) => void;
  onSearchCatalog: () => void;
  labels: {
    region: string;
    resultCount: (count: number) => string;
    emptyLibrary: string;
    noResults: (query: string) => string;
    searchCatalog: string;
    station: string;
    find: string;
    playlist: string;
    play: string;
    open: string;
    stationLocation: string;
    playlistCount: (count: number) => string;
  };
};

export const LibrarySearchResults = ({
  results,
  query,
  emptyLibrary,
  stationSourceLabel,
  onSelectStation,
  onSelectFind,
  onSelectPlaylist,
  onSearchCatalog,
  labels
}: Props) => {
  const { locale } = useLocale();

  return (
    <section className="personal-search-results" role="region" aria-label={labels.region} data-personal-search-results>
      <div className="personal-search-count" aria-live="polite" role="status">
        {labels.resultCount(results.length)}
      </div>
      {results.length === 0 ? (
        <div className="personal-search-empty" aria-live="polite">
          <p>{emptyLibrary ? labels.emptyLibrary : labels.noResults(query)}</p>
          {!emptyLibrary ? (
            <button type="button" className="personal-search-catalog" onClick={onSearchCatalog}>
              {labels.searchCatalog}
            </button>
          ) : null}
        </div>
      ) : <ul className="personal-search-list">
        {results.map((entry) => {
          if (entry.kind === 'station') {
            const title = normalizeStationName(entry.station.name);
            const location = stationLocation(entry.station);
            return (
              <li key={entry.key}>
                <button
                  className="personal-search-result"
                  type="button"
                  data-personal-search-result="station"
                  onClick={() => onSelectStation(entry.station)}
                >
                  <span className="personal-search-result-copy">
                    <span className="personal-search-result-type">{labels.station}</span>
                    <strong className="personal-search-result-title" title={title}>{title}</strong>
                    <span className="personal-search-result-detail">
                      {[location || labels.stationLocation, stationSourceLabel(entry.source)].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <span className="personal-search-result-action personal-search-result-play">
                    <span aria-hidden="true">▶</span>{labels.play}
                  </span>
                </button>
              </li>
            );
          }

          if (entry.kind === 'find') {
            const detail = `${entry.find.stationName} · ${new Date(entry.find.timestamp).toLocaleString(locale, {
              month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
            })}`;
            return (
              <li key={entry.key}>
                <button
                  className="personal-search-result"
                  type="button"
                  data-personal-search-result="find"
                  data-personal-search-find-id={entry.find.id}
                  onClick={() => onSelectFind(entry.find)}
                >
                  <span className="personal-search-result-copy">
                    <span className="personal-search-result-type">{labels.find}</span>
                    <strong className="personal-search-result-title" title={entry.find.track}>{entry.find.track}</strong>
                    <span className="personal-search-result-detail">{detail}</span>
                  </span>
                  <span className="personal-search-result-action" aria-hidden="true">→</span>
                  <span className="personal-search-sr-only">{labels.open}</span>
                </button>
              </li>
            );
          }

          return (
            <li key={entry.key}>
              <button
                className="personal-search-result"
                type="button"
                data-personal-search-result="playlist"
                data-personal-search-playlist-id={entry.collection.id}
                onClick={() => onSelectPlaylist(entry.collection)}
              >
                <span className="personal-search-result-copy">
                  <span className="personal-search-result-type">{labels.playlist}</span>
                  <strong className="personal-search-result-title" title={entry.collection.name}>{entry.collection.name}</strong>
                  <span className="personal-search-result-detail">
                    {labels.playlistCount(entry.collection.stationIds.length)}
                  </span>
                </span>
                <span className="personal-search-result-action" aria-hidden="true">→</span>
                <span className="personal-search-sr-only">{labels.open}</span>
              </button>
            </li>
          );
        })}
      </ul>}
    </section>
  );
};

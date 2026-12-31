import type { CSSProperties } from 'react';
import type { UserCollection } from '../domain/contracts';
import type { TrackHistoryItem } from '../state/radio/types';
import type { LibraryTab, StationLite } from '../types';
import type { PersonalLibrarySearchEntry, LibrarySearchSource } from '../lib/librarySearch';
import { StationArtwork } from '../components/StationArtwork';
import { LibrarySearchResults } from '../components/LibrarySearchResults';
import { useLocale } from '../state/LocaleContext';
import { FindPostcard } from './FindPostcard';
import { hashArtworkSeed } from '../lib/artwork';
import './LibraryCollectionHome.css';

type Props = {
  favorites: StationLite[];
  collections: UserCollection[];
  stationFor: (id: string) => StationLite | undefined;
  finds: TrackHistoryItem[];
  queueCount: number;
  passportSummary?: { countryCount: number; findCount: number; topFlags: string[] };
  onOpenPassport?: () => void;
  search: string;
  searchResults: PersonalLibrarySearchEntry[];
  searchEmpty: boolean;
  createOpen: boolean;
  createName: string;
  onSearch: (value: string) => void;
  stationSourceLabel: (source: LibrarySearchSource) => string;
  onSelectSearchStation: (station: StationLite) => void;
  onSelectSearchFind: (find: TrackHistoryItem) => void;
  onSelectSearchPlaylist: (collection: UserCollection) => void;
  onSearchCatalog: () => void;
  onSearchInputRef: (input: HTMLInputElement | null) => void;
  onCreateName: (value: string) => void;
  onSaveCreate: () => void;
  onCancelCreate: () => void;
  onAccount: () => void;
  onSettings: () => void;
  onCreate: () => void;
  onBrowse: (tab: LibraryTab) => void;
  onOpenCollection: (id: string) => void;
  onPlayCollection: (collection: UserCollection) => void;
  onShuffleCollection: (collection: UserCollection) => void;
  onPlayFavorites: () => void;
  onShuffleFavorites: () => void;
  labels: {
    title: string;
    search: string;
    account: string;
    settings: string;
    create: string;
    favorites: string;
    favoritesEmpty: string;
    playlists: string;
    finds: string;
    queue: string;
    recent: string;
    play: string;
    shuffle: string;
    open: string;
    all: string;
    stationCount: (count: number) => string;
    searchResultCount: (count: number) => string;
    searchEmptyLibrary: string;
    searchNoResults: (query: string) => string;
    searchStation: string;
    searchFind: string;
    searchPlaylist: string;
    searchPlay: string;
    searchOpen: string;
    searchStationLocation: string;
    searchPlaylistCount: (count: number) => string;
    searchCatalog: string;
    empty: string;
    namePrompt: string;
    save: string;
    cancel: string;
  };
};

const sleevePalettes = [
  { paper: '#d8bda0', ink: '#3f3028', accent: '#8b5546' },
  { paper: '#b8c1a8', ink: '#273126', accent: '#68754f' },
  { paper: '#d8c78f', ink: '#3a321e', accent: '#927040' },
  { paper: '#c7b6bd', ink: '#392c36', accent: '#7e5c71' }
];

export const CollectionSleeve = ({ collection, stations, className = '' }: { collection: UserCollection; stations: StationLite[]; className?: string }) => {
  const hash = hashArtworkSeed(collection.id || collection.name);
  const palette = sleevePalettes[hash % sleevePalettes.length] ?? sleevePalettes[0]!;
  return (
    <span className={`library-sleeve ${className}`} style={{ '--sleeve-paper': palette.paper, '--sleeve-ink': palette.ink, '--sleeve-accent': palette.accent } as CSSProperties} aria-hidden="true">
      <span className={`library-sleeve-motif motif-${(hash >>> 5) % 3}`} />
      <span className="library-sleeve-title">{collection.name}</span>
      <span className="library-sleeve-label">RADIO ATLAS</span>
      {stations.slice(0, 3).length ? <span className="library-sleeve-logos">{stations.slice(0, 3).map((station) => <StationArtwork key={station.stationuuid} station={station} size="sm" />)}</span> : null}
    </span>
  );
};

const pluralCat = (count: number, locale: string): 'one' | 'few' | 'many' | 'other' => {
  try {
    const form = new Intl.PluralRules(locale).select(count);
    if (form === 'one' || form === 'few' || form === 'many') return form;
    return 'other';
  } catch {
    return 'other';
  }
};

export const LibraryCollectionHome = (props: Props) => {
  const { t, locale } = useLocale();
  const {
    favorites, collections, stationFor, finds, queueCount, passportSummary, onOpenPassport, search, searchResults, searchEmpty, createOpen, createName,
    onSearch, stationSourceLabel, onSelectSearchStation, onSelectSearchFind, onSelectSearchPlaylist, onSearchCatalog, onSearchInputRef,
    onCreateName, onSaveCreate, onCancelCreate, onAccount, onSettings, onCreate, onBrowse,
    onOpenCollection, onPlayCollection, onShuffleCollection, onPlayFavorites, onShuffleFavorites, labels
  } = props;
  const firstFilled = collections.find((collection) => collection.stationIds.some((id) => stationFor(id)));
  const firstFilledStations = firstFilled?.stationIds.map(stationFor).filter(Boolean) as StationLite[] | undefined;
  const recentFind = finds[0];
  const completelyEmpty = !recentFind && !collections.length && !favorites.length && queueCount === 0;

  return (
    <div className={`library-preview${search.trim() ? ' library-preview-searching' : ''}${recentFind && !createOpen && !search.trim() ? ' library-preview-has-postcard' : ''}${!recentFind && !collections.length && !createOpen && !search.trim() ? ' library-preview-first-find' : ''}${collections.length ? ' library-preview-has-collections' : ''}`} data-library-home>
      <header className="library-preview-header">
        <h1>{labels.title}</h1>
        <div className="library-preview-header-actions">
          <button className="library-preview-icon" type="button" onClick={onSettings} aria-label={labels.settings} title={labels.settings}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></svg>
          </button>
          <button className="library-preview-icon" type="button" onClick={onAccount} aria-label={labels.account} title={labels.account}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" /></svg>
          </button>
        </div>
      </header>
      <label className="library-preview-search">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.5 4a6.5 6.5 0 1 0 4.05 11.58l4.44 4.44 1.41-1.41-4.44-4.44A6.5 6.5 0 0 0 10.5 4Zm0 2a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Z" /></svg>
        <input ref={onSearchInputRef} type="search" value={search} onChange={(event) => onSearch(event.target.value)} placeholder={labels.search} aria-label={labels.search} />
      </label>
      {search.trim() ? (
        <LibrarySearchResults
          results={searchResults}
          query={search.trim()}
          emptyLibrary={searchEmpty}
          stationSourceLabel={stationSourceLabel}
          onSelectStation={onSelectSearchStation}
          onSelectFind={onSelectSearchFind}
          onSelectPlaylist={onSelectSearchPlaylist}
          onSearchCatalog={onSearchCatalog}
          labels={{
            region: labels.search,
            resultCount: labels.searchResultCount,
            emptyLibrary: labels.searchEmptyLibrary,
            noResults: labels.searchNoResults,
            searchCatalog: labels.searchCatalog,
            station: labels.searchStation,
            find: labels.searchFind,
            playlist: labels.searchPlaylist,
            play: labels.searchPlay,
            open: labels.searchOpen,
            stationLocation: labels.searchStationLocation,
            playlistCount: labels.searchPlaylistCount
          }}
        />
      ) : null}
      {createOpen ? <form className="library-preview-create-form" onSubmit={(event) => { event.preventDefault(); onSaveCreate(); }}>
        <input autoFocus value={createName} onChange={(event) => onCreateName(event.target.value)} placeholder={labels.namePrompt} aria-label={labels.namePrompt} />
        <button className="library-preview-primary" type="submit" disabled={!createName.trim()}>{labels.save}</button>
        <button type="button" onClick={onCancelCreate}>{labels.cancel}</button>
      </form> : null}
      {!search.trim() ? <>
        {recentFind && !createOpen ? <FindPostcard key={recentFind.id} find={recentFind} station={stationFor(recentFind.stationId)} total={finds.length} onBrowse={() => onBrowse('tracks')} /> : null}
        {!recentFind && !collections.length && !createOpen ? (
          <section className="library-first-find-card" aria-labelledby="library-first-find-title" data-find-empty-postcard>
            <div className="library-first-find-copy">
              <span className="library-preview-overline">{labels.finds}</span>
              <h2 id="library-first-find-title">{t('finds.firstFindTitle')}</h2>
              <p>{t('finds.firstFindHint')}</p>
              <div className="library-first-find-actions">
                <button className="library-preview-primary" type="button" onClick={onSearchCatalog}>
                  {t('library.emptyFindStation')}
                </button>
                <button className="library-preview-create" type="button" onClick={onCreate}>
                  ＋ {labels.create}
                </button>
              </div>
              <button className="library-preview-find library-first-find-all" type="button" onClick={() => onBrowse('tracks')}>
                <span>{t('journal.findsAll')}</span><strong aria-hidden="true">→</strong>
              </button>
            </div>
          </section>
        ) : null}
        {collections.length ? <div className="library-preview-a-layout">
          {firstFilled ? <section className="library-preview-featured" aria-label={labels.playlists}>
            <button className="library-preview-feature-art" type="button" onClick={() => onOpenCollection(firstFilled.id)} aria-label={`${labels.open}: ${firstFilled.name}`}>
              <CollectionSleeve collection={firstFilled} stations={firstFilledStations ?? []} className="library-preview-artwork" /><span className="library-preview-sleeve-edge" aria-hidden="true" />
            </button>
            <div className="library-preview-feature-copy">
              <span className="library-preview-overline">{labels.playlists}</span><h2>{firstFilled.name}</h2>
              <span className="library-preview-count">{labels.stationCount(firstFilled.stationIds.length)}</span>
              <div className="library-preview-actions"><button className="library-preview-primary" type="button" onClick={() => onPlayCollection(firstFilled)}>{labels.play}</button><button type="button" onClick={() => onShuffleCollection(firstFilled)}>{labels.shuffle}</button></div>
            </div>
          </section> : null}
          <section className="library-preview-playlists">
            <div className="library-preview-section-head"><h2>{labels.playlists}</h2><button type="button" onClick={() => onBrowse('collections')}>{labels.all}</button></div>
            {collections.filter((collection) => collection.id !== firstFilled?.id).slice(0, 4).map((collection) => {
              const stations = collection.stationIds.map(stationFor).filter(Boolean) as StationLite[];
              return <article key={collection.id} className="library-preview-cover-row">
                <button className="library-preview-cover-open" type="button" onClick={() => onOpenCollection(collection.id)} aria-label={`${labels.open}: ${collection.name}`}>
                  <span className="library-preview-cover"><CollectionSleeve collection={collection} stations={stations} className="library-preview-artwork" /><span className="library-preview-sleeve-edge" aria-hidden="true" /></span>
                  <span className="library-preview-cover-copy"><strong>{collection.name}</strong><small>{labels.stationCount(collection.stationIds.length)}</small></span>
                </button>
                {stations.length ? <button className="library-preview-row-play" type="button" onClick={() => onPlayCollection(collection)} aria-label={`${labels.play}: ${collection.name}`}>▶</button> : null}
              </article>;
            })}
          </section>
        </div> : null}
        {completelyEmpty ? (
          <nav className="library-empty-links" aria-label={labels.title}>
            <button type="button" onClick={() => onBrowse('favorites')}>{labels.favorites}</button>
            <button type="button" onClick={() => onBrowse('recent')}>{labels.recent}</button>
            <button type="button" onClick={() => onBrowse('queue')}>{labels.queue}</button>
          </nav>
        ) : (
        <div className="library-preview-support-row">
          <section className="library-preview-favorites">
            <div className="library-preview-section-head"><h2>{labels.favorites}</h2><button type="button" onClick={() => onBrowse('favorites')}>{labels.all}</button></div>
            {favorites.length ? <div className="library-preview-actions"><button className="library-preview-primary" onClick={onPlayFavorites} type="button">{labels.play}</button><button onClick={onShuffleFavorites} type="button">{labels.shuffle}</button></div> : <button className="library-preview-inline-link" type="button" onClick={() => onBrowse('favorites')}>{labels.favoritesEmpty}</button>}
          </section>
          <button className="library-preview-recent" type="button" onClick={() => onBrowse('recent')}>
            <span className="library-preview-overline">{labels.recent}</span>
            <strong>{labels.open}</strong>
          </button>
          <button className="library-preview-queue" type="button" onClick={() => onBrowse('queue')}><span className="library-preview-overline">{labels.queue}</span><strong>{queueCount}</strong><span>{labels.open}</span></button>
          {!recentFind && collections.length ? <button className="library-preview-find" type="button" onClick={() => onBrowse('tracks')}>
            <span className="library-preview-overline">{labels.finds}</span><strong>{labels.open} →</strong>
          </button> : null}
          {!recentFind && !collections.length && !createOpen ? <button className="library-preview-create" type="button" onClick={onCreate}>＋ {labels.create}</button> : null}
        </div>
        )}
        {collections.length || recentFind ? <button className="library-preview-create" type="button" onClick={onCreate}>＋ {labels.create}</button> : null}
        {onOpenPassport ? (
          <button
            type="button"
            className="library-passport-entry"
            data-library-passport-entry
            onClick={onOpenPassport}
          >
            <span className="library-passport-entry-copy">
              <strong>{t('passport.title')}</strong>
              <small>
                {passportSummary && passportSummary.findCount > 0
                  ? t('passport.entrySummary', {
                      countries: t(`passport.countriesCount.${pluralCat(passportSummary.countryCount, locale)}`, { count: passportSummary.countryCount }),
                      finds: t(`passport.findsCount.${pluralCat(passportSummary.findCount, locale)}`, { count: passportSummary.findCount })
                    })
                  : t('passport.entryEmpty')}
              </small>
            </span>
            <span className="library-passport-entry-meta" aria-hidden="true">
              {passportSummary?.topFlags?.length ? <span>{passportSummary.topFlags.join(' ')}</span> : null}
              <span>→</span>
            </span>
          </button>
        ) : null}
      </> : null}
    </div>
  );
};

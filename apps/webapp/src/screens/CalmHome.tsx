import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { StationLite } from '../types';
import type { CatalogMoodRail } from '../domain/contracts';
import { useCatalog } from '../state/CatalogContext';
import { useLibrary, usePlayback, useShell } from '../state/RadioContext';
import { useLocale } from '../state/LocaleContext';
import { isAiAssistantEnabled } from '../lib/aiChat';
import { normalizeStationName } from '../lib/stationUtils';
import { calmGenreGroups } from '../lib/calmDiscoveries';
import { stationGenreFamily, type GenreFamily } from '../lib/stationGenre';
import {
  formatLocalizedStationTags,
  isMusicShowcaseStation,
  scoreMusicShowcaseStation
} from '../lib/musicShowcaseFilter';
import type { ShelfSnapshot } from './CalmCatalogShelf';
import { CalmBrowseSheet } from './CalmBrowseSheet';
import { CalmPoster } from './CalmPoster';
import { CalmCrossroads, type Crossroad } from './CalmCrossroads';
import { localizedCountry } from '../lib/countryName';
import { CalmLiraFace } from '../components/CalmLiraFace';
import { StationArtwork } from '../components/StationArtwork';
import { CalmSourceSheet } from './CalmSourceSheet';
import { CalmStoriesSheet } from './CalmStoriesSheet';
import { CalmStationRow } from './CalmStationRow';
import { CalmDiscoveryStage } from './CalmDiscoveryStage';
import { HomeMemoryCard } from './HomeMemoryCard';
import { pickHomeMemory } from '../lib/homeMemory';
import { prewarmStations } from '../lib/streamPrewarm';
import { resolveNowPlayingTrust } from '../lib/trackTrust';
import { MUSIC_SERVICE_UI_ORDER, SERVICE_SHORT_LABELS, cleanTrackQuery } from '../lib/musicServiceLinks';
import { useTrackServiceOpener } from '../components/TrackServiceMenu';
import { buildStories, storyStations, topCountries, type CalmStory } from './calmStories';
import { diversifyCalmPoolByCountry } from './calmHomeStations';
import './calm-home-wave.css';
import './calm-home-poster.css';
import { reportFindAction } from '../lib/findActions';
import type { TrackHistoryItem } from '../state/radio/types';

// Home starts with one clear offer and one size-paged live catalogue; deeper
// thematic and geographic exploration follows. Browsing never changes audio.
// Nothing here starts audio except an explicit Play; a Play from the grid
// hands the grid to the queue, so the Feed continues exactly that set.

type Props = {
  station: StationLite;
  stations: StationLite[];
  discoveryStations: StationLite[];
  moodRails: CatalogMoodRail[];
  onPlay: (station: StationLite, playlist: StationLite[], source: string) => void;
  onSearch: (query: string) => void;
};

type Sheet =
  | { kind: 'trail'; query: Crossroad; title: string; picks: StationLite[] }
  | { kind: 'story'; story: CalmStory }
  | { kind: 'country'; country: string }
  | { kind: 'genre'; id: string; query: string; tags: string[]; stations: StationLite[] }
  | null;

type LiveFilter = 'all' | 'favorites' | 'recent' | GenreFamily;
const livePage = () => typeof window === 'undefined' ? 4 : window.innerWidth >= 900 ? 12 : window.innerWidth >= 600 ? 6 : 4;

type DiscoveryVisit = { seed: number; scrollY?: number; shelves: Map<string, ShelfSnapshot>; crossroad: { country: string; tag: string; countries?: string[] }; live?: { filter: LiveFilter; pages: number } };
// SPA-only visit memory: the scroll position and the pages a sheet already
// loaded, so opening the Feed or the Globe and coming back lands where the
// listener left. Public catalogue state only; a reload drops it.
let discoveryVisit: DiscoveryVisit | undefined;
const resumeDiscovery = (seed: number): DiscoveryVisit => {
  if (!discoveryVisit || discoveryVisit.seed !== seed) discoveryVisit = { seed, shelves: new Map(), crossroad: { country: '', tag: 'jazz' } };
  return discoveryVisit;
};

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
);
const ARROW = 'M5 12h14M14 7l5 5-5 5';

const dedupe = (list: StationLite[]) => [...new Map(list.map((s) => [s.stationuuid, s])).values()];

const CalmHomePoster = ({ story, word, lead = false }: { story: CalmStory; word?: string; lead?: boolean }) => {
  return <div className="calm-home-poster">
    <CalmPoster art={story.art} word={word} lead={lead} />
  </div>;
};

export function CalmHome({ station, stations, discoveryStations, moodRails, onPlay, onSearch }: Props) {
  const { t, locale } = useLocale();
  const { summary, fetchStationById } = useCatalog();
  const { player, nowPlaying, nowPlayingStatus, copyTrack, queue, playNext, playPrevious, playStation } = usePlayback();
  const { trackHistory, knownStations, favorites, recent, playbackHistory, isStationHiddenFromRecommendations, isFavorite, toggleFavorite } = useLibrary();
  const { setActiveSection, openLibraryTab, homeState, setGlobeFocusRegionId, setGlobeFocusStationId, setSkinLabOpen, requestChat, openSearchGenres } = useShell();
  const { preferredService, preferredShortLabel, selectDefaultService, openTrackInService, pickerModal } = useTrackServiceOpener();
  const [discovery] = useState(() => resumeDiscovery(homeState.sessionSeed));
  const [sourceFind, setSourceFind] = useState<TrackHistoryItem | null>(null);
  const openSource = (selected: StationLite) => { setSourceFind(null); setSource(selected); };
  useLayoutEffect(() => {
    window.scrollTo({ top: discovery.scrollY || 0, behavior: 'instant' });
    return () => { discovery.scrollY = window.scrollY; };
  }, [discovery]);

  // Frozen for the visit: play, save and capture never reshuffle the offers.
  const [visit] = useState(() => {
    const basePool = dedupe([station, ...stations, ...discoveryStations])
      .filter((s) => !isStationHiddenFromRecommendations(s.stationuuid) && s.lastcheckok !== 0);
    const musicPool = basePool.filter((s) => isMusicShowcaseStation(s));
    const rawPool = musicPool.length >= 4 ? musicPool : basePool;
    const stationIsGolden =
      rawPool[0]?.stationuuid === station.stationuuid &&
      isMusicShowcaseStation(station) &&
      Boolean(stationGenreFamily(station));
    let pool = rawPool;
    if (!stationIsGolden && rawPool.length > 1) {
      const bestLead = [...rawPool]
        .filter((candidate) => Boolean(stationGenreFamily(candidate)))
        .sort((a, b) => scoreMusicShowcaseStation(b) - scoreMusicShowcaseStation(a))[0]
        ?? [...rawPool].sort((a, b) => scoreMusicShowcaseStation(b) - scoreMusicShowcaseStation(a))[0];
      if (bestLead && bestLead.stationuuid !== rawPool[0]?.stationuuid) {
        pool = [bestLead, ...rawPool.filter((item) => item.stationuuid !== bestLead.stationuuid)];
      }
    }
    pool = diversifyCalmPoolByCountry(pool);
    const pickedStation = pool[0] ?? station;
    const rails = moodRails.map((rail) => {
      const visible = rail.stations.filter((s) => !isStationHiddenFromRecommendations(s.stationuuid) && s.lastcheckok !== 0);
      const curated = visible.filter((s) => isMusicShowcaseStation(s));
      return { ...rail, stations: curated.length ? curated : visible };
    });
    const stories = buildStories(pool, rails);
    const lead = stories[0];
    const leadStations = lead ? storyStations(lead, pool, rails) : [];
    const usedStoryLeads = new Set<string>(leadStations[0] ? [leadStations[0].stationuuid] : []);
    const storyStationsById = new Map<string, StationLite[]>();
    if (lead) storyStationsById.set(lead.id, leadStations);
    for (const s of stories.slice(1)) {
      const ranked = storyStations(s, pool, rails, usedStoryLeads);
      if (ranked[0]) usedStoryLeads.add(ranked[0].stationuuid);
      storyStationsById.set(s.id, ranked);
    }
    const aroundCandidates = summary?.aroundTheWorld?.stations.filter((s) => s.lastcheckok !== 0) || [];
    const aroundMusic = aroundCandidates.filter((s) => isMusicShowcaseStation(s));
    const aroundList = (aroundMusic.length ? aroundMusic : aroundCandidates).slice(
      0,
      typeof window !== 'undefined' && window.innerWidth >= 600 ? 6 : 3
    );
    return {
      station: pickedStation,
      pool,
      rails,
      stories,
      storyStationsById,
      lead,
      // «Включай» plays the surface's own recommendation, so it is the first
      // visible starter — the listener sees what the button will start.
      storySources: leadStations,
      starters: leadStations.slice(0, typeof window !== 'undefined' && window.innerWidth >= 600 ? 3 : 2),
      countries: topCountries(pool, typeof window !== 'undefined' && window.innerWidth >= 600 ? 6 : 3),
      around: summary?.aroundTheWorld && aroundList.length ? { label: summary.aroundTheWorld.label, stations: aroundList } : null,
      genres: calmGenreGroups(pool).slice(0, typeof window !== 'undefined' && window.innerWidth >= 900 ? 12 : 8),
      finds: trackHistory.slice(0, 3),
      memory: pickHomeMemory({ trackHistory, knownStations, sessionSeed: homeState.sessionSeed, locale })
    };
  });
  const [sheet, setSheet] = useState<Sheet>(null);
  const [source, setSource] = useState<StationLite | null>(null);
  const [allStories, setAllStories] = useState(false);
  const [homeServiceBarOpen, setHomeServiceBarOpen] = useState(false);
  const [memoryBusy, setMemoryBusy] = useState(false);
  const [memoryError, setMemoryError] = useState(false);
  const memoryRequestIdRef = useRef(0);
  const mountedRef = useRef(true);
  const playbackEpochRef = useRef(0);
  const playbackSig = `${player.current?.stationuuid ?? ''}|${player.pending?.stationuuid ?? ''}|${player.isPlaying ? '1' : '0'}`;
  const lastPlaybackSigRef = useRef(playbackSig);
  if (lastPlaybackSigRef.current !== playbackSig) {
    lastPlaybackSigRef.current = playbackSig;
    playbackEpochRef.current += 1;
  }
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      memoryRequestIdRef.current += 1;
    };
  }, []);
  useEffect(() => () => { discovery.scrollY = window.scrollY; }, [discovery]);

  // The choice: the visit's pool, the listener's own stations first, and the
  // quick narrowings that exist in it — never a chip that yields nothing.
  const [pageSize, setPageSize] = useState(livePage);
  useEffect(() => {
    const onResize = () => setPageSize(livePage());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const [liveFilter, setLiveFilter] = useState<LiveFilter>(discovery.live?.filter ?? 'all');
  const [livePages, setLivePages] = useState(discovery.live?.pages ?? 1);
  const liveShown = pageSize * livePages;
  useEffect(() => { discovery.live = { filter: liveFilter, pages: livePages }; }, [discovery, liveFilter, livePages]);
  const own = useMemo(() => dedupe([...favorites, ...recent]).filter((s) => s.lastcheckok !== 0), [favorites, recent]);
  const liveAll = useMemo(() => dedupe([...own, ...visit.pool]), [own, visit.pool]);
  const liveChips = useMemo(() => {
    const families = new Map<GenreFamily, number>();
    liveAll.forEach((s) => { const family = stationGenreFamily(s); if (family) families.set(family, (families.get(family) ?? 0) + 1); });
    const chips: Array<{ id: LiveFilter; label: string; count: number }> = [{ id: 'all', label: t('journal.liveAll'), count: liveAll.length }];
    const eligibleFavorites = dedupe(favorites).filter((s) => s.lastcheckok !== 0);
    const eligibleRecent = dedupe(recent).filter((s) => s.lastcheckok !== 0);
    if (eligibleFavorites.length) chips.push({ id: 'favorites', label: t('journal.liveFavorites'), count: eligibleFavorites.length });
    if (eligibleRecent.length) chips.push({ id: 'recent', label: t('journal.liveRecent'), count: eligibleRecent.length });
    [...families.entries()].filter(([, count]) => count >= 3).sort((a, b) => b[1] - a[1]).slice(0, 5)
      .forEach(([family, count]) => chips.push({ id: family, label: t(`mapExplorer.families.${family}`), count }));
    return chips;
  }, [favorites, liveAll, recent, t]);
  const liveList = useMemo(() => {
    if (liveFilter === 'favorites') return dedupe(favorites).filter((s) => s.lastcheckok !== 0);
    if (liveFilter === 'recent') return dedupe(recent).filter((s) => s.lastcheckok !== 0);
    if (liveFilter === 'all') return liveAll;
    return liveAll.filter((s) => stationGenreFamily(s) === liveFilter);
  }, [favorites, liveAll, liveFilter, recent]);
  const liveVisible = liveList.slice(0, liveShown);
  const selectLive = (id: LiveFilter) => { setLiveFilter(id); setLivePages(1); };

  const listener = player.pending ?? player.current ?? null;
  const offer = listener ?? visit.station;
  const onAir = player.current?.stationuuid === offer.stationuuid && player.isPlaying && !player.pending;
  // Keep Home's status vocabulary aligned with the calm Feed. A pending
  // restored station is idle/paused, while only the player's buffering state
  // earns the connecting label; otherwise a failed or starting row reads as
  // paused even though its next action is retry or resume.
  const listenerStatus = !listener
    ? 'idle'
    : player.status === 'error'
      ? 'error'
      : listener && player.pending?.stationuuid === listener.stationuuid && player.status === 'buffering'
        ? 'buffering'
        : player.isPlaying && player.current?.stationuuid === listener.stationuuid
          ? 'playing'
          : player.status === 'buffering'
            ? 'buffering'
            : 'paused';
  const listenerStatusLabel = listenerStatus === 'error'
    ? t('journal.feedFailed')
    : listenerStatus === 'playing'
      ? t('journal.nowOnAir')
      : listenerStatus === 'buffering'
        ? t('journal.feedConnecting')
        : t('journal.nowPaused');
  const liveTrust = resolveNowPlayingTrust({
    station: offer,
    track: nowPlaying,
    metadataStatus: nowPlayingStatus,
    playerStatus: player.status,
    failure: player.failure
  });
  const liveTrack = onAir && liveTrust.track ? liveTrust.track : '';
  const liveTrackSaved = Boolean(
    liveTrack && trackHistory.some((item) => item.stationId === offer.stationuuid && item.track === liveTrack)
  );
  const queueIndex = listener ? queue.items.findIndex((item) => item.stationuuid === listener.stationuuid) : -1;
  const queueOwnsListener = queueIndex >= 0;
  const stageDeck = queueOwnsListener ? queue.items : visit.pool;
  const stageIndex = queueOwnsListener ? queueIndex : Math.max(0, stageDeck.findIndex((item) => item.stationuuid === offer.stationuuid));
  const stageNext = stageDeck.slice(stageIndex + 1, stageIndex + 4);
  const stageHasNext = stageIndex >= 0 && stageIndex < stageDeck.length - 1;
  const stageNextFirstId = stageNext[0]?.stationuuid ?? '';
  const stageNextSecondId = stageNext[1]?.stationuuid ?? '';
  const stageNextThirdId = stageNext[2]?.stationuuid ?? '';
  const offerId = offer.stationuuid;
  const prewarmTargetsRef = useRef<{ offer: StationLite; next: StationLite[] }>({ offer, next: stageNext });
  prewarmTargetsRef.current = { offer, next: stageNext };
  useEffect(() => {
    const activePlayback = onAir || listenerStatus === 'buffering';
    const { offer: currentOffer, next } = prewarmTargetsRef.current;
    const targets = activePlayback ? next.slice(0, 3) : [currentOffer, ...next.slice(0, 2)];
    prewarmStations(targets, { activePlayback });
  }, [listenerStatus, offerId, onAir, stageNextFirstId, stageNextSecondId, stageNextThirdId]);
  const stagePrevious = stageIndex > 0;
  const historyIndex = playbackHistory.map((item) => item.stationuuid).lastIndexOf(offer.stationuuid);
  const canGoPrevious = queueOwnsListener && queue.sourceId !== 'history'
      ? queueIndex > 0
      : queueOwnsListener
        ? historyIndex > 0
        : stagePrevious;
  const startHomeDeck = (selected = visit.station) => playStation(selected, {
    playlist: visit.pool,
    sourceId: 'home-calm',
    sourceLabel: t('journal.stageQueue')
  });
  const openNewDeck = () => {
    const activeId = offer.stationuuid;
    const nextDeck = visit.pool.filter((item) => item.stationuuid !== activeId);
    const first = nextDeck[0];
    if (first) playStation(first, { playlist: nextDeck, sourceId: 'home-calm', sourceLabel: t('journal.stageQueue') });
  };
  const ai = isAiAssistantEnabled();
  const openGlobe = (country: string) => { setGlobeFocusRegionId(country); setActiveSection('globe'); };
  const playMemoryStation = (target: StationLite) => {
    if (queue.items.length > 0) {
      const existingIdx = queue.items.findIndex((item) => item.stationuuid === target.stationuuid);
      if (existingIdx >= 0) {
        queue.playAtIndex(existingIdx);
        return;
      }
      onPlay(
        target,
        [target, ...queue.items.filter((item) => item.stationuuid !== target.stationuuid)],
        'home-memory'
      );
      return;
    }
    const fallbackQueue = [
      target,
      ...visit.pool.filter((item) => item.stationuuid !== target.stationuuid)
    ];
    onPlay(target, fallbackQueue, 'home-memory');
  };
  const handleMemoryListen = async () => {
    const memory = visit.memory;
    if (!memory) return;
    if (player.current?.stationuuid === memory.find.stationId && player.isPlaying && !player.pending) {
      memoryRequestIdRef.current += 1;
      void player.toggle();
      return;
    }
    setMemoryError(false);
    if (memory.station?.url_resolved) {
      memoryRequestIdRef.current += 1;
      reportFindAction(memory.find, 'station', 'home');
      playMemoryStation(memory.station);
      return;
    }
    const requestId = ++memoryRequestIdRef.current;
    const epochAtStart = playbackEpochRef.current;
    setMemoryBusy(true);
    try {
      const resolved = await fetchStationById(memory.find.stationId);
      if (
        !mountedRef.current ||
        requestId !== memoryRequestIdRef.current ||
        playbackEpochRef.current !== epochAtStart
      ) {
        return;
      }
      if (!resolved || !resolved.url_resolved) {
        setMemoryError(true);
        return;
      }
      reportFindAction(memory.find, 'station', 'home');
      playMemoryStation(resolved);
    } catch {
      if (
        mountedRef.current &&
        requestId === memoryRequestIdRef.current &&
        playbackEpochRef.current === epochAtStart
      ) {
        setMemoryError(true);
      }
    } finally {
      if (mountedRef.current && requestId === memoryRequestIdRef.current) {
        setMemoryBusy(false);
      }
    }
  };
  const handleMemoryGlobe = () => {
    const memory = visit.memory;
    if (!memory) return;
    setGlobeFocusStationId(memory.find.stationId);
    setActiveSection('globe');
  };
  const openLibrary = (tab: 'tracks' | 'collections' | 'favorites') => openLibraryTab(tab);
  const storyTitle = (story: CalmStory) => t(`journal.stories.${story.copyKey}.title`);
  const storyKicker = (story: CalmStory) => t(`journal.stories.${story.copyKey}.kicker`);
  const storyCopy = (story: CalmStory) => t(`journal.stories.${story.copyKey}.copy`);
  const storyWord = (story: CalmStory) => t(`journal.stories.${story.copyKey}.poster`);
  const stories = useMemo(() => visit.stories.slice(1), [visit.stories]);
  const offerFamily = stationGenreFamily(offer);
  const renderLiveRow = (s: StationLite, playlist: StationLite[]) => {
    const current = listener?.stationuuid === s.stationuuid;
    const currentOnAir = current && player.current?.stationuuid === s.stationuuid && player.isPlaying && !player.pending;
    const name = normalizeStationName(s.name);
    const family = stationGenreFamily(s);
    const fallbackTag = family ? t(`mapExplorer.families.${family}`) : (formatLocalizedStationTags(s.tags, locale, 1, s.name)[0] ?? '');
    const meta = current
      ? listenerStatusLabel
      : [localizedCountry(s, locale), fallbackTag].filter(Boolean).join(' · ');
    const actionLabel = current
      ? `${player.status === 'error' ? t('dock.retry') : currentOnAir ? t('common.pause') : t('common.play')}: ${name}`
      : t('journal.playStation', { name });
    return <article key={s.stationuuid} className="calm-live-row" data-calm-live-station={s.stationuuid} data-current={current || undefined} data-live-playing={currentOnAir || undefined} data-genre-family={family || undefined}>
      <button className="calm-live-open calm-row-play" onClick={() => {
        if (current && listenerStatus === 'buffering') return;
        if (current && currentOnAir) void player.toggle();
        else if (current && player.status !== 'error' && player.current?.stationuuid === s.stationuuid) void player.toggle();
        else onPlay(s, playlist, 'home-live');
      }} aria-label={actionLabel}>
        <StationArtwork station={s} size="sm" className="calm-row-art" />
        <span className="calm-live-copy"><strong>{name}</strong><small>{meta}</small></span>
        <span className="calm-live-play-icon" aria-hidden="true">
          <Icon d={currentOnAir ? 'M8 5h3v14H8zM13 5h3v14h-3z' : 'M7 4l12 8-12 8V4z'} />
        </span>
      </button>
      <button className="calm-icon calm-live-info" onClick={() => openSource(s)} aria-label={t('journal.sourceOpen', { name })}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M12 10.5v5M12 7.5h.01" /></svg>
      </button>
    </article>;
  };

  return <div className="calm-home calm-journal" data-calm-home>
    {sheet?.kind === 'trail' && <CalmBrowseSheet title={sheet.title} kicker={t('journal.crossroads.kicker')} query={sheet.query} picks={sheet.picks} cache={discovery.shelves} source="home-trail" onPlay={onPlay} onSource={openSource} onClose={() => setSheet(null)} />}
    {sheet?.kind === 'story' && <CalmBrowseSheet title={storyTitle(sheet.story)} kicker={storyKicker(sheet.story)} copy={storyCopy(sheet.story)} art={sheet.story.art} word={storyWord(sheet.story)} query={sheet.story.query} picks={visit.storyStationsById.get(sheet.story.id) ?? storyStations(sheet.story, visit.pool, visit.rails)} queue={visit.storyStationsById.get(sheet.story.id) ?? storyStations(sheet.story, visit.pool, visit.rails)} cache={discovery.shelves} source={`home-story-${sheet.story.id}`} onPlay={onPlay} onSource={openSource} onClose={() => setSheet(null)} />}
    {sheet?.kind === 'country' && <CalmBrowseSheet title={localizedCountry({ country: sheet.country }, locale)} kicker={t('journal.mapTitle')} query={{ country: sheet.country }} picks={visit.pool.filter((s) => s.country.trim() === sheet.country)} cache={discovery.shelves} source="home-country" onPlay={onPlay} onSource={openSource} onClose={() => setSheet(null)} />}
    {sheet?.kind === 'genre' && <CalmBrowseSheet title={t(`calm.directions.${sheet.id}.eyebrow`)} kicker={t('journal.genresTitle')} query={{ tag: sheet.query, tags: sheet.tags, collectionRank: true }} picks={sheet.stations} cache={discovery.shelves} source="home-genre" onPlay={onPlay} onSource={openSource} onClose={() => setSheet(null)} />}
    {source && <CalmSourceSheet station={source} onClose={() => { setSource(null); setSourceFind(null); }} onPlayIntent={() => { if (sourceFind) reportFindAction(sourceFind, 'station', 'home'); }} onPlay={(s) => {
      const queuedIndex = queue.items.findIndex((item) => item.stationuuid === s.stationuuid);
      if (queuedIndex >= 0) queue.playAtIndex(queuedIndex);
      else onPlay(s, [s], 'home-source');
    }} />}
    {allStories && <CalmStoriesSheet stories={visit.stories} onSelect={(story) => setSheet({ kind: 'story', story })} onClose={() => setAllStories(false)} />}
    {pickerModal}

    <header className="calm-journal-heading">
      <h1>RadioAtlas</h1>
      <div>
        <button className="calm-search-pill calm-glass" data-calm-search-trigger aria-label={t('journal.search')} onClick={() => onSearch('')}>
          <Icon d="M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0" />
          <span>{t('journal.search')}</span>
        </button>
        {trackHistory.length > 0 && (
          <button
            className="calm-finds-pill calm-glass"
            data-calm-finds-jump
            aria-label={`${t('journal.findsTitle')}: ${trackHistory.length}`}
            onClick={() => openLibrary('tracks')}
          >
            <Icon d="M6 3h12v18l-6-4-6 4V3Z" />
            <span>{trackHistory.length}</span>
          </button>
        )}
        <button className="calm-icon calm-glass" aria-label={t('journal.appearance')} onClick={() => setSkinLabOpen(true)}><Icon d="M12 3a9 9 0 1 0 0 18c3 0 1-3 3-4s6 1 6-5a9 9 0 0 0-9-9M7 8h.01M12 6h.01M17 9h.01M6 13h.01" /></button>
      </div>
    </header>

    <div className="calm-home-hero-row">
    <CalmDiscoveryStage
      station={offer}
      status={listenerStatus}
      statusLabel={listenerStatusLabel}
      country={localizedCountry(offer, locale)}
      details={[offer.state.trim(), offerFamily ? t(`mapExplorer.families.${offerFamily}`) : ''].filter(Boolean).join(' · ')}
      track={liveTrack}
      trackSaved={liveTrackSaved}
      trackServiceLabel={preferredShortLabel ? t('journal.openTrackInNamed', { service: preferredShortLabel }) : undefined}
      favorite={isFavorite(offer.stationuuid)}
      isPlaying={onAir}
      canRetry={listenerStatus === 'error'}
      nextStations={stageNext}
      hasNext={stageHasNext}
      hasPrevious={canGoPrevious}
      canDiscover={visit.pool.some((item) => item.stationuuid !== offer.stationuuid)}
      onPlay={() => {
        if (listenerStatus === 'buffering') return;
        if (onAir) { void player.toggle(); return; }
        if (listenerStatus === 'error' && queueOwnsListener) { queue.playAtIndex(queueIndex); return; }
        if (!listener || !queueOwnsListener) { startHomeDeck(listener ?? visit.station); return; }
        void player.toggle();
      }}
      onNext={() => {
        if (!stageHasNext) { openNewDeck(); return; }
        if (queueOwnsListener) { playNext(); return; }
        startHomeDeck(stageDeck[stageIndex + 1]);
      }}
      onSelectStation={(selected) => {
        const selectedIndex = stageDeck.findIndex((item) => item.stationuuid === selected.stationuuid);
        if (queueOwnsListener && selectedIndex >= 0) queue.playAtIndex(selectedIndex);
        else startHomeDeck(selected);
      }}
      onPrevious={() => {
        if (!canGoPrevious) return;
        if (queueOwnsListener) playPrevious();
        else startHomeDeck(stageDeck[stageIndex - 1]);
      }}
      onToggleFavorite={() => toggleFavorite(offer)}
      onDiscover={openNewDeck}
      onSource={() => openSource(offer)}
      onCatchTrack={() => {
        void copyTrack();
      }}
      onOpenTrackService={() =>
        openTrackInService(liveTrack, {
          onBeforeOpen: () => {
            if (!liveTrackSaved) {
              void copyTrack();
            }
          }
        })
      }
    />
      {stories.length > 0 && <section className="calm-section calm-home-moods" data-calm-stories>
          <div className="calm-heading"><h2>{t('journal.moods')}</h2><button className="calm-text" data-calm-stories-all onClick={() => setAllStories(true)}>{t('journal.moodsMore')} <Icon d={ARROW} /></button></div>
          <div className="calm-story-rail">{stories.map((story) => <button key={story.id} className="calm-story" data-calm-story={story.id} aria-label={storyTitle(story)} onClick={() => setSheet({ kind: 'story', story })}>
            <CalmHomePoster story={story} word={storyWord(story)} />
            <span className="calm-story-open" aria-hidden="true"><Icon d="M9 18l6-6-6-6" /></span>
          </button>)}</div>
        </section>}

    </div>
    {visit.memory && (
      <HomeMemoryCard
        memory={visit.memory}
        isPlaying={player.current?.stationuuid === visit.memory.find.stationId && player.isPlaying && !player.pending}
        busy={memoryBusy}
        error={memoryError}
        trackServiceLabel={preferredShortLabel ? t('journal.openTrackInNamed', { service: preferredShortLabel }) : undefined}
        onListen={() => { void handleMemoryListen(); }}
        onShowOnGlobe={handleMemoryGlobe}
        onFindTrack={
          cleanTrackQuery(visit.memory.find.track)
            ? () =>
                openTrackInService(visit.memory!.find.track, {
                  onOpen: () => reportFindAction(visit.memory!.find, 'service', 'home')
                })
            : undefined
        }
      />
    )}
    <div className="calm-home-first-row">
      <div className="calm-home-radio">
        <section className="calm-section calm-live" data-calm-live data-calm-live-catalog>
          <div className="calm-heading"><h2>{t('journal.liveTitle')}</h2><button className="calm-text" onClick={() => onSearch('')}>{t('journal.liveCatalog')} <Icon d={ARROW} /></button></div>
          <div className="calm-live-chips" role="group" aria-label={t('journal.liveTitle')}>
            {liveChips.map((chip) => <button key={chip.id} className="calm-chip" aria-pressed={liveFilter === chip.id} data-calm-live-filter={chip.id} onClick={() => selectLive(chip.id)}>{chip.label} · {chip.count}</button>)}
          </div>
          <div className="calm-live-list">{liveVisible.map((s) => renderLiveRow(s, liveVisible))}</div>
          <div className="calm-live-foot">
            <small>{t('journal.liveCount', { shown: String(liveVisible.length), total: String(liveList.length) })}</small>
            {liveVisible.length < liveList.length
              ? <button className="calm-more-live" data-calm-live-more onClick={() => setLivePages((pages) => pages + 1)}>{t('journal.liveMore')}</button>
              : <button className="calm-more-live" onClick={() => onSearch('')}>{t('journal.liveCatalog')}</button>}
          </div>
        </section>
      </div>
    </div>

    <section className="calm-section calm-home-finds" data-calm-personal>
      <div className="calm-heading">
        <h2>{t('journal.findsTitle')}</h2>
        <button className="calm-text" onClick={() => openLibrary('tracks')}>
          {trackHistory.length > 0 ? `${t('journal.findsAll')} · ${trackHistory.length}` : t('home.seeAll')} <Icon d={ARROW} />
        </button>
      </div>

      <div className="calm-home-services" data-calm-home-services role="group" aria-label={t('finds.defaultServiceBar')}>
        <div className="calm-home-services-head">
          <span className="calm-home-services-label">{t('finds.defaultServiceBar')}</span>
          <button
            type="button"
            className="calm-home-service-toggle"
            data-home-service-toggle
            aria-expanded={homeServiceBarOpen}
            onClick={() => setHomeServiceBarOpen((open) => !open)}
          >
            <span>{preferredService ? SERVICE_SHORT_LABELS[preferredService] : t('finds.chooseService')}</span>
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        </div>
        {homeServiceBarOpen ? (
          <div className="calm-home-services-chips">
            {MUSIC_SERVICE_UI_ORDER.map((service) => (
              <button
                key={service}
                type="button"
                className={`calm-home-service-chip${preferredService === service ? ' is-active' : ''}`}
                data-home-default-service={service}
                aria-pressed={preferredService === service}
                onClick={() => {
                  selectDefaultService(service);
                  setHomeServiceBarOpen(false);
                }}
              >
                {SERVICE_SHORT_LABELS[service]}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {visit.finds.length > 0 ? (
        <div className="calm-saved-finds-list">
          {visit.finds.map((find) => {
            const findSource = knownStations.find((s) => s.stationuuid === find.stationId);
            return (
              <article className="calm-saved-find" key={find.id} data-home-find={find.id}>
                <Icon d="M6 3h12v18l-6-4-6 4V3Z" />
                <div className="calm-saved-find-copy">
                  <strong>{find.track}</strong>
                  <small>
                    {find.stationName}
                    {findSource ? (
                      <>
                        {' · '}
                        <button
                          type="button"
                          className="calm-saved-find-source-btn"
                          onClick={() => { setSourceFind(find); setSource(findSource); }}
                        >
                          {t('journal.backToSource')}
                        </button>
                      </>
                    ) : null}
                  </small>
                </div>
                <div className="calm-saved-find-actions">
                  <button
                    type="button"
                    className="calm-saved-find-open"
                    data-home-find-open={find.id}
                    aria-label={
                      preferredShortLabel
                        ? t('finds.openInNamed', { service: preferredShortLabel })
                        : t('finds.openInService')
                    }
                    onClick={() => openTrackInService(find.track, { onOpen: () => reportFindAction(find, 'service', 'home') })}
                  >
                    <span>{preferredShortLabel || t('finds.postcardFind')}</span>
                    <Icon d="M7 17L17 7M9 7h8v8" />
                  </button>
                  {preferredService && (
                    <button
                      type="button"
                      className="calm-saved-find-other"
                      data-home-find-other={find.id}
                      aria-label={t('finds.openInOther')}
                      onClick={() => openTrackInService(find.track, { forcePicker: true, onOpen: () => reportFindAction(find, 'service', 'home') })}
                    >
                      <span aria-hidden="true">⋯</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <button className="calm-teaser calm-find" type="button" onClick={() => openLibrary('tracks')}>
          <Icon d="M6 3h12v18l-6-4-6 4V3Z" />
          <span>
            <strong>{t('journal.teaserTitle')}</strong>
            <small>{t('journal.findsServicesHint')}</small>
          </span>
          <Icon d={ARROW} />
        </button>
      )}

      {ai && (
        <div className="calm-welcome" data-calm-lira-context>
          <button className="calm-lira-line" onClick={() => requestChat()} data-calm-lira>
            <span className="calm-lira-face" aria-hidden="true"><CalmLiraFace /></span>
            <span><strong>{t('journal.liraName')}</strong><span>{t('journal.liraLine')}</span></span>
          </button>
        </div>
      )}
    </section>

    <div className="calm-home-discovery">

        {visit.lead && <section className="calm-section calm-lead" data-calm-lead={visit.lead.id}>
          <button className="calm-story calm-story-lead" onClick={() => setSheet({ kind: 'story', story: visit.lead as CalmStory })}>
            <CalmHomePoster story={visit.lead} word={storyWord(visit.lead)} lead />
            <span className="calm-story-caption"><span><small>{storyKicker(visit.lead)}</small><strong>{storyTitle(visit.lead)}</strong></span><span>{t('journal.openStory')} <Icon d={ARROW} /></span></span>
          </button>
          {visit.starters.length > 0 && <div className="calm-starters"><span className="calm-eyebrow">{t('journal.storySources')}</span>
            <div className="calm-rows">{visit.starters.map((s) => <CalmStationRow key={s.stationuuid} station={s} onPlay={() => onPlay(s, visit.storySources, 'home-starter')} onOpen={() => openSource(s)} />)}</div>
          </div>}
        </section>}

        {visit.around && <section className="calm-section calm-country-issue" data-calm-around>
          <div className="calm-heading"><div><h2>{t('journal.aroundTitle')}</h2><small className="calm-around-country">{localizedCountry({ country: visit.around.label }, locale)}</small></div></div>
          <div className="calm-rows">{visit.around.stations.map((s) => <CalmStationRow key={s.stationuuid} station={s} onPlay={() => onPlay(s, visit.around!.stations, 'home-around')} onOpen={() => openSource(s)} />)}</div>
          <div className="calm-row-actions"><button className="calm-text" onClick={() => setSheet({ kind: 'country', country: visit.around!.label })}>{t('calm.moreStations')} <Icon d={ARROW} /></button><button className="calm-text" onClick={() => openGlobe(visit.around!.label)}>{t('journal.aroundMore')} <Icon d={ARROW} /></button></div>
        </section>}

        <CalmCrossroads memory={discovery.crossroad} countries={visit.countries} onOpen={(query, title, picks) => setSheet({ kind: 'trail', query, title, picks })} onPlay={onPlay} onSource={setSource} onMap={openGlobe} />

        {visit.genres.length > 0 && <section className="calm-section" data-calm-genres>
          <div className="calm-heading"><h2>{t('journal.genresTitle')}</h2><button className="calm-text" data-calm-all-genres onClick={openSearchGenres}>{t('journal.genresAll')} <Icon d={ARROW} /></button></div>
          <div className="calm-genre-grid">{visit.genres.map((group) => <button key={group.id} className="calm-genre-door" onClick={() => setSheet({ kind: 'genre', id: group.id, query: group.query, tags: group.tags, stations: group.stations })}><strong>{t(`journal.genreNames.${group.id}`)}</strong><span aria-hidden="true">↗</span></button>)}</div>
        </section>}

      </div>
  </div>;
}

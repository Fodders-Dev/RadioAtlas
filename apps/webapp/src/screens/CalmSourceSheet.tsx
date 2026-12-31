import { useEffect, useRef, useState } from 'react';
import type { StationLite } from '../types';
import { useLibrary, usePlayback, useShell } from '../state/RadioContext';
import { useLocale } from '../state/LocaleContext';
import { isAiAssistantEnabled } from '../lib/aiChat';
import { localizedCountry } from '../lib/countryName';
import { formatLocalizedStationTags } from '../lib/musicShowcaseFilter';
import { stationGenreSlug } from '../lib/stationGenre';
import { formatCountryLabel, normalizeStationName } from '../lib/stationUtils';
import { StationArtwork } from '../components/StationArtwork';
import { resolveStationStory, type StationStory } from '../lib/stationStory';

// A source, not a player: what the catalogue knows about a station and the
// things a listener does with one — play it, keep it, add it to a playlist, put
// it on the map, ask Лира about it. Opening this never changes the air.
export const shouldReportSourcePlayIntent = ({
  isPlaying,
  isSourceBuffering
}: {
  isPlaying: boolean;
  isSourceBuffering: boolean;
}) => !isPlaying && !isSourceBuffering;

type CalmSourceSheetProps = {
  station: StationLite;
  onClose: () => void;
  onPlay: (station: StationLite) => void;
  onPlayIntent?: () => void;
};

export function CalmSourceSheet({ station, onClose, onPlay, onPlayIntent }: CalmSourceSheetProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [resolvedStory, setResolvedStory] = useState<{ stationId: string; story: StationStory } | null>(null);
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const [playlistDraft, setPlaylistDraft] = useState('');
  const { t, locale } = useLocale();
  const { player, queue } = usePlayback();
  const {
    isFavorite,
    toggleFavorite,
    collections,
    addStationToCollection,
    addStationToNewCollection
  } = useLibrary();
  const { setGlobeFocusStationId, setActiveSection, requestChat, notify } = useShell();
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    const stationId = station.stationuuid;
    const controller = new AbortController();
    let live = true;
    setResolvedStory(null);
    setPlaylistOpen(false);
    setPlaylistDraft('');
    void resolveStationStory(stationId, controller.signal).then((story) => {
      if (live && story) setResolvedStory({ stationId, story });
    }).catch(() => undefined);
    return () => { live = false; controller.abort(); };
  }, [station.stationuuid]);
  const current = (player.current ?? player.pending)?.stationuuid === station.stationuuid;
  const playing = current && player.isPlaying;
  const queueEditBlocked = Boolean(player.pending && player.status === 'buffering');
  const sourceIsBuffering =
    player.pending?.stationuuid === station.stationuuid && player.status === 'buffering';
  const genre = stationGenreSlug(station);
  const countryText = localizedCountry(station, locale) || formatCountryLabel(station.country);
  const stateText = formatCountryLabel(station.state);
  const locationParts = [stateText, countryText].filter(
    (part, index, all) =>
      Boolean(part) &&
      all.findIndex((other) => other?.toLowerCase() === part?.toLowerCase()) === index
  );
  const locationText = locationParts.join(', ');
  const genreLabel = genre ? t(`genre.${genre}`) : '';
  const localizedTagList = formatLocalizedStationTags(station.tags, locale, 5, station.name)
    .filter((tag) => {
      const low = tag.trim().toLowerCase();
      if (!low || low === 'music' || low === 'radio' || low === 'музыка' || low === 'радио') return false;
      if (genreLabel && low === genreLabel.trim().toLowerCase()) return false;
      return true;
    });
  const localizedTags = localizedTagList.slice(0, 4).join(' · ');
  const tags = localizedTags;
  const queued = queue.items.some((item) => item.stationuuid === station.stationuuid);
  const site = station.homepage && /^https?:/.test(station.homepage) ? station.homepage : null;
  const close = () => dialog.current?.close();
  const name = normalizeStationName(station.name);
  const story = resolvedStory?.stationId === station.stationuuid ? resolvedStory.story : null;
  const about = station.description?.trim() || story?.description || '';
  const artworkStation = story?.artworkUrl && !station.stationArtwork?.trim()
    ? { ...station, stationArtwork: story.artworkUrl }
    : station;
  const handlePlay = () => {
    if (shouldReportSourcePlayIntent({ isPlaying: playing, isSourceBuffering: sourceIsBuffering })) {
      onPlayIntent?.();
    }
    if (current && player.status !== 'error') {
      void player.toggle();
      return;
    }
    onPlay(station);
  };

  return <dialog ref={dialog} className="calm-sheet calm-source-sheet" aria-labelledby="calm-source-title" onClose={onClose} data-calm-source={station.stationuuid}>
    <div className="calm-sheet-handle" aria-hidden="true" />
    <div className="calm-sheet-head"><span className="calm-eyebrow">{locationText || countryText || ''}</span><button className="calm-icon" onClick={close} aria-label={t('common.close')}>×</button></div>
    <div className="calm-source-profile">
      <StationArtwork station={artworkStation} size="card" className="calm-source-art" />
      <h2 id="calm-source-title">{name}</h2>
      <p>{[locationText, genreLabel, station.language?.split(',')[0]?.trim()].filter(Boolean).join(' · ')}</p>
      {tags ? <p className="calm-source-tags">{tags}</p> : null}
    </div>
    {about && <p className="calm-source-story-description">{about}</p>}
    {story?.artists.length ? <p className="calm-source-story-artists"><strong>{t('journal.stageStoryArtists')}</strong> {story.artists.slice(0, 3).join(' · ')}</p> : null}
    {story?.sourceUrl && <a className="calm-source-story-link" href={story.sourceUrl} target="_blank" rel="noreferrer">{t('journal.stageStorySource', { source: story.sourceLabel })}</a>}
    <button className="calm-primary calm-primary-wide" data-source-play onClick={handlePlay}>
      <span aria-hidden="true">{playing ? '❚❚' : '▶'}</span> {playing ? t('journal.sourcePause') : t('journal.sourcePlay')}
    </button>
    {queueEditBlocked ? <p id="calm-source-queue-edit-pending" className="calm-footnote" role="status">{t('queue.editPending')}</p> : null}
    <div className="calm-sheet-rows">
      <button className="calm-sheet-row" aria-pressed={isFavorite(station.stationuuid)} onClick={() => toggleFavorite(station)} data-source-favorite>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.4 4.9 13.3a4.2 4.2 0 0 1 6-6l1.1 1.1 1.1-1.1a4.2 4.2 0 0 1 6 6L12 20.4Z" /></svg>
        <span>{t(isFavorite(station.stationuuid) ? 'journal.sourceUnfavorite' : 'journal.sourceFavorite')}</span>
      </button>
      <button className="calm-sheet-row" data-source-map onClick={() => { close(); setGlobeFocusStationId(station.stationuuid); setActiveSection('globe'); }}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 2c-2.2 0-4 3.1-4 7s1.8 7 4 7 4-3.1 4-7-1.8-7-4-7ZM3 12h18" /></svg>
        <span>{t('journal.sourceOnMap')}</span><i aria-hidden="true">→</i>
      </button>
      <button
        className="calm-sheet-row"
        onClick={() => { queue.enqueue(station); }}
        disabled={queueEditBlocked}
        title={queueEditBlocked ? t('queue.editPending') : undefined}
        aria-describedby={queueEditBlocked ? 'calm-source-queue-edit-pending' : undefined}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18M3 11h12M3 17h9M18 14l4 3-4 3z" /></svg>
        <span>{t(queued ? 'journal.sourceQueued' : 'journal.sourceQueue')}</span>
      </button>
      <button
        className="calm-sheet-row"
        type="button"
        aria-expanded={playlistOpen}
        data-source-playlist-toggle
        onClick={() => {
          setPlaylistDraft('');
          setPlaylistOpen((prev) => !prev);
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h11M4 11h11M4 16h7M18 11v8M14 15h8" /></svg>
        <span>{t('stationTable.addToPlaylist')}</span>
        <i aria-hidden="true">{playlistOpen ? '−' : '＋'}</i>
      </button>
      {playlistOpen ? (
        <div className="calm-source-playlists" data-source-playlists>
          {collections.length ? (
            <div className="calm-source-playlist-list">
              {collections.map((collection) => {
                const alreadyAdded = collection.stationIds.includes(station.stationuuid);
                const isFull = collection.stationIds.length >= 128;
                return (
                  <button
                    key={collection.id}
                    type="button"
                    className="calm-source-playlist-item"
                    disabled={alreadyAdded || isFull}
                    onClick={() => {
                      addStationToCollection(collection.id, station);
                      notify(t('toast.stationAddedToPlaylist', { station: name, playlist: collection.name }));
                      setPlaylistOpen(false);
                    }}
                  >
                    <span>{collection.name}</span>
                    <small>
                      {alreadyAdded
                        ? t('library.collectionAlreadyHasStation')
                        : isFull
                          ? t('library.collectionFull')
                          : t('library.collectionCount', { count: collection.stationIds.length })}
                    </small>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="calm-source-playlist-empty">{t('library.noPlaylistsYet')}</p>
          )}
          <form
            className="calm-source-playlist-form"
            onSubmit={(event) => {
              event.preventDefault();
              const trimmed = playlistDraft.trim().slice(0, 48);
              if (!trimmed) return;
              addStationToNewCollection(trimmed, station);
              notify(t('toast.stationAddedToPlaylist', { station: name, playlist: trimmed }));
              setPlaylistDraft('');
              setPlaylistOpen(false);
            }}
          >
            <input
              value={playlistDraft}
              maxLength={48}
              onChange={(event) => setPlaylistDraft(event.target.value)}
              placeholder={t('library.createCollectionPrompt')}
              aria-label={t('library.createCollectionPrompt')}
            />
            <button type="submit" disabled={!playlistDraft.trim()}>
              {t('library.createAndAddToPlaylist')}
            </button>
          </form>
        </div>
      ) : null}
      {isAiAssistantEnabled() && <button className="calm-sheet-row" onClick={() => { close(); requestChat('', station); }}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 14 9l6.5 2-6.5 2-2 6.5-2-6.5L5.5 11 12 9l2-6.5Z" /></svg>
        <span>{t('journal.sourceLira')}</span><i aria-hidden="true">→</i>
      </button>}
      {site && <a className="calm-sheet-row" href={site} target="_blank" rel="noopener noreferrer">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-3 3M14 11a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l3-3" /></svg>
        <span>{t('journal.sourceSite')}</span><i aria-hidden="true">↗</i>
      </a>}
    </div>
    <details className="calm-source-about-data">
      <summary className="calm-footnote">{t('journal.aboutData')}</summary>
      <p className="calm-footnote">{t('journal.catalogNote')}</p>
    </details>
  </dialog>;
}

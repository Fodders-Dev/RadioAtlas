import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CSSProperties } from 'react';
import type { TrackHistoryItem } from '../state/radio/types';
import type { StationLite } from '../types';
import { useLocale } from '../state/LocaleContext';
import { useCatalog } from '../state/CatalogContext';
import { usePlayback } from '../state/RadioContext';
import { localizedCountry } from '../lib/countryName';
import { useTrackServiceOpener } from '../components/TrackServiceMenu';
import { MUSIC_SERVICE_UI_ORDER, SERVICE_MONOGRAM, type MusicServiceId } from '../lib/musicServiceLinks';
import { useDialog } from '../lib/useDialog';
import { reportFindAction } from '../lib/findActions';
import { hashArtworkSeed } from '../lib/artwork';
import './FindPostcard.css';

const loadSource = () => import('./CalmSourceSheet');
const CalmSourceSheet = lazy(() => loadSource().then((module) => ({ default: module.CalmSourceSheet })));

const postcardPalettes = [
  { sky: '#d8c796', hill: '#a3a483', sage: '#647663', clay: '#a75f48', sun: '#e0b965', ink: '#3c382d', paper: '#eee4cb', text: '#302c26' },
  { sky: '#d3b7a0', hill: '#b98d73', sage: '#6f7866', clay: '#9e604c', sun: '#e5bd6e', ink: '#382f2b', paper: '#eee1d3', text: '#342b27' },
  { sky: '#c4c7a4', hill: '#9c9c7d', sage: '#596d68', clay: '#a7664e', sun: '#e2c179', ink: '#2d3632', paper: '#e8e5cf', text: '#2e342f' }
];

type Props = {
  find: TrackHistoryItem;
  station?: StationLite;
  total: number;
  onBrowse: () => void;
};

export function FindPostcard({ find, station, total, onBrowse }: Props) {
  const { t, locale } = useLocale();
  const { fetchStationById, getStationById } = useCatalog();
  const { queue, playStation } = usePlayback();
  const {
    preferredService,
    preferredFullLabel,
    selectDefaultService,
    openTrackInService,
    pickerModal
  } = useTrackServiceOpener();
  const [changingService, setChangingService] = useState(false);
  const [source, setSource] = useState<StationLite | null>(null);
  const [sourceBusy, setSourceBusy] = useState(false);
  const [sourceError, setSourceError] = useState(false);
  const serviceDialogRef = useRef<HTMLDivElement>(null);
  const serviceTriggerRef = useRef<HTMLButtonElement>(null);
  const sourceTriggerRef = useRef<HTMLButtonElement>(null);
  const sequence = useRef(0);

  useDialog(serviceDialogRef, {
    isOpen: changingService,
    onClose: () => setChangingService(false)
  });
  useEffect(() => () => { sequence.current += 1; }, [find.id]);

  const date = new Date(find.timestamp);
  const validDate = Number.isFinite(find.timestamp) && find.timestamp > 0 && Number.isFinite(date.getTime());
  const foundDate = validDate ? date.toLocaleDateString(locale, {
    day: 'numeric', month: 'short', year: 'numeric'
  }) : '';
  const foundTime = validDate ? date.toLocaleTimeString(locale, {
    hour: '2-digit', minute: '2-digit'
  }) : '';
  const country = station?.country ? localizedCountry(station, locale) : '';
  const stationName = find.stationName;
  const paletteSeed = hashArtworkSeed(`${find.stationId}:${find.track}`);
  const palette = postcardPalettes[paletteSeed % postcardPalettes.length] ?? postcardPalettes[0]!;
  const postcardStyle = {
    '--post-sky': palette.sky,
    '--post-hill': palette.hill,
    '--post-sage': palette.sage,
    '--post-clay': palette.clay,
    '--post-sun': palette.sun,
    '--post-line-ink': palette.ink,
    '--post-paper': palette.paper,
    '--post-ink': palette.text
  } as CSSProperties;

  const findSource = async () => {
    const token = ++sequence.current;
    setSourceBusy(true);
    setSourceError(false);
    try {
      const cached = station?.stationuuid === find.stationId ? station : getStationById(find.stationId);
      const resolved = cached?.stationuuid === find.stationId
        ? cached
        : await fetchStationById(find.stationId);
      if (token !== sequence.current) return;
      if (!resolved || resolved.stationuuid !== find.stationId) {
        setSourceError(true);
        return;
      }
      await loadSource();
      if (token === sequence.current) setSource(resolved);
    } catch {
      if (token === sequence.current) setSourceError(true);
    } finally {
      if (token === sequence.current) setSourceBusy(false);
    }
  };

  const playSource = (sourceStation: StationLite) => {
    const queuedIndex = queue.items.findIndex(
      (item) => item.stationuuid === sourceStation.stationuuid
    );
    if (queuedIndex >= 0) queue.playAtIndex(queuedIndex);
    else playStation(sourceStation, { sourceId: 'library-find-source' });
  };

  const closeSource = () => {
    setSource(null);
    sequence.current += 1;
    window.setTimeout(() => sourceTriggerRef.current?.focus({ preventScroll: true }), 0);
  };

  const cancelSourceLookup = () => {
    sequence.current += 1;
    setSourceBusy(false);
    setSourceError(false);
  };

  return (
    <section
      className="find-postcard"
      aria-label={t('finds.postcardSource')}
      data-find-postcard
      style={postcardStyle}
    >
      <div className="find-postcard-art" aria-hidden="true">
        <svg className="find-postcard-landscape" viewBox="0 0 680 420" preserveAspectRatio="xMidYMid slice">
          <defs>
            <pattern id="find-engrave" width="14" height="14" patternUnits="userSpaceOnUse">
              <path d="M0 13.5h14" stroke="currentColor" strokeOpacity=".22" strokeWidth=".7" />
            </pattern>
            <clipPath id="find-disc"><circle cx="340" cy="153" r="91" /></clipPath>
          </defs>
          <rect width="680" height="420" fill="var(--post-sky)" />
          <path d="M0 229 102 153l79 57 98-108 90 96 91-55 97 91 73-48 50 46v188H0Z" fill="var(--post-hill)" />
          <path d="M0 264q91-69 188-7t199-9q95-69 165-4t128-3v179H0Z" fill="var(--post-sage)" />
          <path d="M0 306q120-47 226 2t210-3q112-42 244-5v123H0Z" fill="var(--post-clay)" />
          <path d="M0 229 102 153l79 57 98-108 90 96 91-55 97 91 73-48 50 46v188H0Z" fill="url(#find-engrave)" />
          <circle cx="340" cy="153" r="100" fill="var(--post-clay)" />
          <circle cx="340" cy="153" r="91" fill="var(--post-sun)" />
          <g clipPath="url(#find-disc)" fill="none" stroke="var(--post-line-ink)" strokeOpacity=".7">
            <circle cx="340" cy="153" r="20" /><circle cx="340" cy="153" r="31" />
            <circle cx="340" cy="153" r="43" /><circle cx="340" cy="153" r="55" />
            <circle cx="340" cy="153" r="67" /><circle cx="340" cy="153" r="79" />
          </g>
          <circle cx="340" cy="153" r="7" fill="var(--post-line-ink)" />
          <path d="M0 365q93-23 173-2t183-2q106-21 177-1t147-1" fill="none" stroke="var(--post-paper)" strokeWidth="2" opacity=".8" />
        </svg>
        <span className="find-postcard-mark">
          RadioAtlas{country ? ` · ${country}` : ''}
        </span>
      </div>

      <div className="find-postcard-copy">
        {validDate ? <time className="find-postcard-time" dateTime={date.toISOString()}>
          {foundDate} · {foundTime}
        </time> : null}
        <h2 title={find.track}>{find.track}</h2>
        <div className="find-postcard-source">
          <strong title={stationName}>{stationName}</strong>
          <button
            className="find-postcard-listen"
            type="button"
            ref={sourceTriggerRef}
            onClick={() => { if (sourceBusy) cancelSourceLookup(); else void findSource(); }}
            aria-label={sourceBusy ? t('finds.postcardCancelLookup') : t('journal.sourceOpen', { name: stationName })}
          >
            {sourceBusy ? t('finds.postcardCancelLookup') : <>
              <span>{t('finds.postcardStation')}</span>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13m-5-5 5 5-5 5" /></svg>
            </>}
          </button>
        </div>
        <div className="find-postcard-actions">
          <button
            className="find-postcard-search"
            type="button"
            onClick={() => openTrackInService(find.track, {
              onOpen: () => reportFindAction(find, 'service', 'postcard')
            })}
          >
            {preferredService
              ? t('finds.postcardSearchWith', { service: preferredFullLabel ?? '' })
              : <>{t('finds.postcardFind')} <span aria-hidden="true">↗</span></>}
          </button>
          <button
            className="find-postcard-change"
            type="button"
            ref={serviceTriggerRef}
            aria-label={t('finds.postcardChangeService')}
            title={t('finds.postcardChangeService')}
            onClick={() => setChangingService(true)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </button>
        </div>
        {sourceError ? (
          <p className="find-postcard-error" role="status">
            {t('finds.postcardSourceUnavailable')}
          </p>
        ) : null}
        <button className="find-postcard-all library-preview-find" type="button" onClick={onBrowse}>
          <strong>{t('journal.findsAll')} · {total} →</strong>
        </button>
      </div>

      {changingService ? createPortal(
        <div
          className="find-postcard-service-overlay"
          role="dialog"
          aria-modal="true"
          aria-label={t('finds.postcardChooseService')}
          ref={serviceDialogRef}
        >
          <button
            type="button"
            className="find-postcard-scrim"
            data-dialog-backdrop
            aria-label={t('common.close')}
            onClick={() => setChangingService(false)}
          />
          <div className="find-postcard-service-card">
            <h3>{t('finds.postcardChooseService')}</h3>
            {MUSIC_SERVICE_UI_ORDER.map((id: MusicServiceId) => (
              <button
                key={id}
                type="button"
                data-find-service-choice={id}
                aria-pressed={preferredService === id}
                onClick={() => {
                  selectDefaultService(id);
                  setChangingService(false);
                  serviceTriggerRef.current?.focus();
                }}
              >
                <span aria-hidden="true">{SERVICE_MONOGRAM[id]}</span>
                {t(`finds.services.${id}`)}
              </button>
            ))}
          </div>
        </div>,
        document.body
      ) : null}
      {pickerModal}
      {source ? (
        <Suspense fallback={null}>
          <CalmSourceSheet
            station={source}
            onClose={closeSource}
            onPlay={playSource}
            onPlayIntent={() => reportFindAction(find, 'station', 'postcard')}
          />
        </Suspense>
      ) : null}
    </section>
  );
}

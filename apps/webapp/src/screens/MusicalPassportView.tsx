import { useMemo, useState } from 'react';
import {
  buildMusicPassport,
  formatPassportShareText,
  PASSPORT_STYLES,
  readPassportStyle,
  savePassportStyle,
  type PassportStyleId
} from '../lib/musicPassport';
import { renderPassportPostcardPng } from '../lib/passportPostcardCanvas';
import { shareStationLink } from '../lib/telegram';
import { useLocale } from '../state/LocaleContext';
import { useLibrary, usePlayback, useShell } from '../state/RadioContext';
import type { StationLite } from '../types';
import './musical-passport.css';

type Props = {
  onBack: () => void;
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

const BACK_PATH = 'M15 5l-7 7 7 7';
const SHARE_PATH = 'M12 3v12m0-12-4 4m4-4 4 4M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5';
const DOWNLOAD_PATH = 'M12 3v12m0 0-4-4m4 4 4-4M5 19h14';
const PLAY_PATH = 'M8 5v14l11-7Z';

export function MusicalPassportView({ onBack }: Props) {
  const { t, locale } = useLocale();
  const { trackHistory, knownStations, favorites, recent } = useLibrary();
  const { queue, playStation } = usePlayback();
  const { setActiveSection, setGlobeFocusRegionId, notify } = useShell();

  const [style, setStyle] = useState<PassportStyleId>(() => readPassportStyle());
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const passport = useMemo(
    () =>
      buildMusicPassport({
        trackHistory,
        knownStations,
        favorites,
        recent,
        locale
      }),
    [favorites, knownStations, locale, recent, trackHistory]
  );

  const selectedMonth = useMemo(() => {
    if (!selectedMonthKey) return null;
    return passport.months.find((m) => m.key === selectedMonthKey) ?? null;
  }, [passport.months, selectedMonthKey]);

  const selectStyle = (next: PassportStyleId) => {
    setStyle(next);
    savePassportStyle(next);
  };

  const handleShare = async () => {
    const text = formatPassportShareText(passport, selectedMonth, locale);
    const outcome = await shareStationLink({
      url: 'https://radioatlas.ru',
      title: t('passport.title'),
      text
    });
    if (outcome === 'clipboard') notify(t('toast.linkCopied'));
    else if (outcome === 'telegram' || outcome === 'web-share' || outcome === 'opened') notify(t('toast.shareOpened'));
    else if (outcome === 'failed') notify(t('toast.shareFailed'));
  };

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const blob = await renderPassportPostcardPng(passport, {
        style,
        month: selectedMonth,
        labels: {
          brand: t('passport.cardBrand'),
          title: t('passport.title'),
          countries: t('passport.statsCountries'),
          cities: t('passport.statsCities'),
          finds: t('passport.statsFinds'),
          topStation: t('passport.topStationLabel'),
          signatureTrack: t('passport.signatureTrackLabel'),
          footer: t('passport.cardFooter')
        }
      });
      if (!blob) {
        notify(t('passport.downloadFailed'));
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `radioatlas-passport-${selectedMonth?.key || 'all'}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      notify(t('passport.downloadReady'));
    } catch {
      notify(t('passport.downloadFailed'));
    } finally {
      setDownloading(false);
    }
  };

  const playPassportStation = (station: StationLite) => {
    if (queue.items.length > 0) {
      const idx = queue.items.findIndex((item) => item.stationuuid === station.stationuuid);
      if (idx >= 0) {
        queue.playAtIndex(idx);
        return;
      }
      playStation(station, {
        playlist: [station, ...queue.items.filter((item) => item.stationuuid !== station.stationuuid)],
        sourceId: 'passport-station',
        sourceLabel: t('passport.title')
      });
      return;
    }
    playStation(station, {
      playlist: [station],
      sourceId: 'passport-station',
      sourceLabel: t('passport.title')
    });
  };

  const openCountryOnGlobe = (country: string) => {
    setGlobeFocusRegionId(country);
    setActiveSection('globe');
  };

  const shownFinds = selectedMonth ? selectedMonth.findCount : passport.totalFinds;
  const shownCountries = selectedMonth ? selectedMonth.countryCount : passport.countries.length;
  const shownStation = selectedMonth?.topStationName || passport.topStations[0]?.stationName || '';
  const shownTrack = selectedMonth?.topTrack || passport.topStations[0]?.latestTrack || '';
  const shownStamps = selectedMonth
    ? selectedMonth.countries.slice(0, 6)
    : passport.countries.slice(0, 6).map((c) => `${c.flagEmoji ? `${c.flagEmoji} ` : ''}${c.countryLabel}`);

  return (
    <div className="passport-view" data-music-passport>
      <header className="passport-head">
        <button
          type="button"
          className="passport-back"
          data-passport-back
          onClick={onBack}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={BACK_PATH} />
          </svg>
          <span>{t('common.back')}</span>
        </button>
        <div className="passport-head-copy">
          <span className="passport-kicker">{t('passport.kicker')}</span>
          <h1>{t('passport.title')}</h1>
        </div>
      </header>

      {passport.totalFinds === 0 ? (
        <section className="passport-empty" data-passport-empty>
          <div className="passport-empty-seal" aria-hidden="true">✦</div>
          <h2>{t('passport.emptyTitle')}</h2>
          <p>{t('passport.emptyCopy')}</p>
          <div className="passport-empty-actions">
            <button
              type="button"
              className="passport-btn-primary"
              onClick={() => setActiveSection('globe')}
            >
              {t('passport.emptyOpenGlobe')}
            </button>
            <button
              type="button"
              className="passport-btn-secondary"
              onClick={() => setActiveSection('home')}
            >
              {t('passport.emptyOpenHome')}
            </button>
          </div>
        </section>
      ) : (
        <>
          <section
            className="passport-card"
            data-passport-card
            data-passport-style={style}
            aria-label={t('passport.cardLabel')}
          >
            <div className="passport-card-rings" aria-hidden="true" />
            <div className="passport-card-top">
              <span className="passport-card-brand">{t('passport.cardBrand')}</span>
              {selectedMonth ? <span className="passport-card-period">{selectedMonth.label}</span> : null}
            </div>
            <div className="passport-card-stats">
              <div>
                <strong>{shownCountries}</strong>
                <span>{t('passport.statsCountries')}</span>
              </div>
              <div>
                <strong>{passport.uniqueCityCount}</strong>
                <span>{t('passport.statsCities')}</span>
              </div>
              <div>
                <strong>{shownFinds}</strong>
                <span>{t('passport.statsFinds')}</span>
              </div>
            </div>
            {shownStamps.length > 0 ? (
              <div className="passport-card-stamps">
                {shownStamps.map((stamp) => (
                  <span key={stamp} className="passport-stamp-chip">{stamp}</span>
                ))}
              </div>
            ) : null}
            {shownStation || shownTrack ? (
              <div className="passport-card-highlight">
                {shownStation ? (
                  <p>
                    <span>{t('passport.topStationLabel')}</span>
                    <strong>{shownStation}</strong>
                  </p>
                ) : null}
                {shownTrack ? (
                  <p>
                    <span>{t('passport.signatureTrackLabel')}</span>
                    <em>{shownTrack}</em>
                  </p>
                ) : null}
              </div>
            ) : null}
          </section>

          <section className="passport-controls" aria-label={t('passport.stylesTitle')}>
            <div className="passport-style-row" role="group" aria-label={t('passport.stylesTitle')}>
              {PASSPORT_STYLES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="passport-style-btn"
                  data-passport-style-option={item.id}
                  aria-pressed={style === item.id}
                  onClick={() => selectStyle(item.id)}
                >
                  <span className={`passport-style-swatch swatch-${item.id}`} aria-hidden="true" />
                  <span>{t(item.labelKey)}</span>
                  {item.collector ? <small>{t('passport.collectorBadge')}</small> : null}
                </button>
              ))}
            </div>
            <p className="passport-free-note">{t('passport.freeNote')}</p>
            <div className="passport-export-row">
              <button
                type="button"
                className="passport-btn-primary"
                data-passport-share
                onClick={() => { void handleShare(); }}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d={SHARE_PATH} />
                </svg>
                <span>{t('passport.shareTelegram')}</span>
              </button>
              <button
                type="button"
                className="passport-btn-secondary"
                data-passport-download
                disabled={downloading}
                onClick={() => { void handleDownload(); }}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d={DOWNLOAD_PATH} />
                </svg>
                <span>{downloading ? t('passport.downloading') : t('passport.downloadPng')}</span>
              </button>
            </div>
          </section>

          {passport.months.length > 0 ? (
            <section className="passport-section" data-passport-months>
              <h2>{t('passport.monthsTitle')}</h2>
              <div className="passport-month-strip" role="group" aria-label={t('passport.monthsTitle')}>
                <button
                  type="button"
                  className="passport-month-chip"
                  data-passport-month="all"
                  aria-pressed={selectedMonthKey === null}
                  onClick={() => setSelectedMonthKey(null)}
                >
                  {t('passport.allTime')}
                </button>
                {passport.months.map((month) => (
                  <button
                    key={month.key}
                    type="button"
                    className="passport-month-chip"
                    data-passport-month={month.key}
                    aria-pressed={selectedMonthKey === month.key}
                    onClick={() => setSelectedMonthKey(month.key)}
                  >
                    {month.label} · {month.findCount}
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          {passport.countries.length > 0 ? (
            <section className="passport-section" data-passport-countries>
              <h2>{t('passport.countriesTitle')}</h2>
              <div className="passport-country-grid">
                {passport.countries.map((item) => (
                  <button
                    key={item.country}
                    type="button"
                    className="passport-country-card"
                    data-passport-country={item.country}
                    onClick={() => openCountryOnGlobe(item.country)}
                  >
                    <div className="passport-country-head">
                      <span className="passport-country-flag">
                        {item.flagEmoji || item.countryCode || '•'}
                      </span>
                      <strong>{item.countryLabel}</strong>
                      <span className="passport-country-count">{item.findCount}</span>
                    </div>
                    <small>
                      {item.cities.length > 0
                        ? item.cities.slice(0, 3).join(' · ')
                        : t('passport.stationCount', { count: item.stationCount })}
                    </small>
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          {passport.topStations.length > 0 ? (
            <section className="passport-section" data-passport-stations>
              <h2>{t('passport.stationsTitle')}</h2>
              <ol className="passport-station-list">
                {passport.topStations.map((item, idx) => (
                  <li key={item.stationId} className="passport-station-row">
                    <span className="passport-station-rank">{idx + 1}</span>
                    <div className="passport-station-copy">
                      <strong>{item.stationName}</strong>
                      <small>
                        {[
                          item.flagEmoji ? `${item.flagEmoji} ${item.countryLabel}` : item.countryLabel,
                          t(`passport.findsCount.${pluralCat(item.findCount, locale)}`, { count: item.findCount })
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    </div>
                    {item.station?.url_resolved ? (
                      <button
                        type="button"
                        className="passport-station-play"
                        data-passport-station-play={item.stationId}
                        aria-label={t('journal.playStation', { name: item.stationName })}
                        onClick={() => playPassportStation(item.station!)}
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d={PLAY_PATH} />
                        </svg>
                      </button>
                    ) : null}
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}

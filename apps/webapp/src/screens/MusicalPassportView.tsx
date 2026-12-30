import { useMemo, useState } from 'react';
import {
  buildMusicPassport,
  formatPassportShareText,
  formatPassportStatLabel,
  PASSPORT_STYLES,
  readPassportStyle,
  savePassportStyle,
  type PassportRoutePoint,
  type PassportStyleId
} from '../lib/musicPassport';
import {
  COLLECTOR_PASSPORT_STARS_PRICE,
  hasCollectorPassportAccess,
  startCollectorPassportCheckout
} from '../lib/passportBilling';
import { renderPassportPostcardPng } from '../lib/passportPostcardCanvas';
import { getApiBase } from '../lib/apiBase';
import { shareStationLink } from '../lib/telegram';
import { useLocale } from '../state/LocaleContext';
import { useLibrary, usePlayback, useShell } from '../state/RadioContext';
import { useSession } from '../state/SessionContext';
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
const LOCK_PATH = 'M7 11V8a5 5 0 0 1 10 0v3M6 11h12a1 1 0 0 1 1 1v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7a1 1 0 0 1 1-1Z';

// Stylized continental silhouettes (viewBox 0 0 360 142) matching the PNG postcard.
const SVG_CONTINENTS = [
  'M12,16 L40,12 L85,12 L120,30 L105,46 L99,57 L82,60 L94,68 L100,73 L88,67 L72,58 L55,34 L28,22 Z',
  'M100,72 L120,77 L144,88 L138,105 L126,117 L114,136 L106,126 L108,100 L99,86 Z',
  'M170,46 L172,38 L180,32 L190,24 L206,12 L240,10 L295,8 L350,16 L328,30 L310,44 L300,60 L284,72 L268,60 L252,62 L236,56 L218,50 L206,42 L194,44 Z',
  'M164,66 L170,48 L192,46 L212,52 L224,70 L230,78 L220,98 L208,116 L198,116 L192,98 L188,78 L172,77 Z',
  'M294,104 L312,94 L330,102 L332,116 L318,118 L296,116 Z'
];

const projectSvg = (lat: number, lon: number): [number, number] => [
  ((lon + 180) / 360) * 360,
  ((82 - Math.max(-60, Math.min(82, lat))) / 142) * 142
];

function PassportRouteAtlas({
  points,
  style
}: {
  points: readonly PassportRoutePoint[];
  style: PassportStyleId;
}) {
  const projected = points.map((p) => ({ ...p, xy: projectSvg(p.lat, p.lon) }));
  return (
    <div className={`passport-card-atlas is-${style}`} aria-hidden="true">
      <svg viewBox="0 0 360 142" preserveAspectRatio="xMidYMid slice">
        <g className="atlas-grid">
          <line x1="60" y1="0" x2="60" y2="142" />
          <line x1="120" y1="0" x2="120" y2="142" />
          <line x1="180" y1="0" x2="180" y2="142" />
          <line x1="240" y1="0" x2="240" y2="142" />
          <line x1="300" y1="0" x2="300" y2="142" />
          <line x1="0" y1="47" x2="360" y2="47" />
          <line x1="0" y1="95" x2="360" y2="95" />
        </g>
        {SVG_CONTINENTS.map((d, idx) => (
          <path key={idx} className="atlas-land" d={d} />
        ))}
        {projected.slice(1).map((pt, idx) => {
          const prev = projected[idx]!;
          const [x1, y1] = prev.xy;
          const [x2, y2] = pt.xy;
          const mx = (x1 + x2) / 2;
          const my = Math.min(y1, y2) - Math.min(28, Math.hypot(x2 - x1, y2 - y1) * 0.28);
          return (
            <path
              key={`${prev.label}-${pt.label}-${idx}`}
              className="atlas-arc"
              d={`M${x1.toFixed(1)},${y1.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`}
            />
          );
        })}
        {projected.map((pt, idx) => (
          <g key={`${pt.label}-${idx}`}>
            <circle className="atlas-halo" cx={pt.xy[0]} cy={pt.xy[1]} r="8" />
            <circle className="atlas-dot" cx={pt.xy[0]} cy={pt.xy[1]} r="3.2" />
          </g>
        ))}
      </svg>
    </div>
  );
}

const STAMP_ANGLES = [-3.2, 2.4, -1.8, 3.0, -2.2, 1.9];

export function MusicalPassportView({ onBack }: Props) {
  const { t, locale } = useLocale();
  const { trackHistory, knownStations, favorites, recent } = useLibrary();
  const { queue, playStation } = usePlayback();
  const { setActiveSection, setGlobeFocusRegionId, notify } = useShell();
  const { profile, openAccountSheet, refreshSession } = useSession();

  const [style, setStyle] = useState<PassportStyleId>(() => readPassportStyle());
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [unlocking, setUnlocking] = useState(false);

  const collectorUnlocked = hasCollectorPassportAccess(profile);
  const activeStyleMeta = PASSPORT_STYLES.find((item) => item.id === style) ?? PASSPORT_STYLES[0]!;
  const isStyleLocked = activeStyleMeta.collector && !collectorUnlocked;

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

  const handleUnlockCollector = async () => {
    if (unlocking) return;
    if (!profile) {
      notify(t('passport.collectorUnlockAuthHint'));
      openAccountSheet();
      return;
    }
    setUnlocking(true);
    try {
      const outcome = await startCollectorPassportCheckout({
        apiBase: getApiBase(),
        provider: 'telegram-stars'
      });
      if (outcome === 'paid') {
        await refreshSession();
        notify(t('passport.collectorUnlockPaid'));
      } else if (outcome === 'auth-required') {
        notify(t('passport.collectorUnlockAuthHint'));
        openAccountSheet();
      } else if (outcome === 'opened') {
        notify(t('passport.collectorUnlockOpened'));
      } else if (outcome === 'cancelled') {
        notify(t('passport.collectorUnlockCancelled'));
      } else {
        notify(t('passport.collectorUnlockUnavailable'));
      }
    } finally {
      setUnlocking(false);
    }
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

  const shownFinds = selectedMonth ? selectedMonth.findCount : passport.totalFinds;
  const shownCountries = selectedMonth ? selectedMonth.countryCount : passport.countries.length;
  const shownCities = selectedMonth ? selectedMonth.cityCount : passport.uniqueCityCount;
  const shownStation = selectedMonth?.topStationName || passport.topStations[0]?.stationName || '';
  const shownTrack = selectedMonth?.topTrack || passport.topStations[0]?.latestTrack || '';
  const shownRoutePoints = selectedMonth ? selectedMonth.routePoints : passport.routePoints;
  const shownVisaStamps = selectedMonth
    ? selectedMonth.countryStamps.slice(0, 6).map((c) => ({
        key: c.country,
        code: c.countryCode || 'WL',
        flag: c.flagEmoji,
        label: c.countryLabel,
        count: c.findCount
      }))
    : passport.countries.slice(0, 6).map((c) => ({
        key: c.country,
        code: c.countryCode || 'WL',
        flag: c.flagEmoji,
        label: c.countryLabel,
        count: c.findCount
      }));

  const countriesLabel = formatPassportStatLabel('countries', shownCountries, locale);
  const citiesLabel = formatPassportStatLabel('cities', shownCities, locale);
  const findsLabel = formatPassportStatLabel('finds', shownFinds, locale);

  const handleDownload = async () => {
    if (downloading) return;
    if (isStyleLocked) {
      notify(t('passport.collectorLockedDownload', { stars: COLLECTOR_PASSPORT_STARS_PRICE }));
      return;
    }
    setDownloading(true);
    try {
      const blob = await renderPassportPostcardPng(passport, {
        style,
        month: selectedMonth,
        labels: {
          brand: t('passport.cardBrand'),
          title: t('passport.title'),
          countries: countriesLabel,
          cities: citiesLabel,
          finds: findsLabel,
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
      a.download = `radioatlas-passport-${selectedMonth?.key || 'all'}-${style}.png`;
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
            <div className={`passport-card-motif is-${style}`} aria-hidden="true" />
            <div className="passport-card-top">
              <span className="passport-card-brand">{t('passport.cardBrand')}</span>
              <span className="passport-card-serial" data-passport-serial>{passport.serialCode}</span>
            </div>
            {selectedMonth ? (
              <span className="passport-card-period" data-passport-period>{selectedMonth.label}</span>
            ) : null}

            <div className="passport-card-stats">
              <div>
                <strong data-passport-stat-countries>{shownCountries}</strong>
                <span>{countriesLabel}</span>
              </div>
              <div>
                <strong data-passport-stat-cities>{shownCities}</strong>
                <span>{citiesLabel}</span>
              </div>
              <div>
                <strong data-passport-stat-finds>{shownFinds}</strong>
                <span>{findsLabel}</span>
              </div>
            </div>

            <PassportRouteAtlas points={shownRoutePoints} style={style} />

            {shownVisaStamps.length > 0 ? (
              <div className="passport-card-stamps" data-passport-visa-stamps>
                {shownVisaStamps.map((stamp, idx) => (
                  <span
                    key={stamp.key}
                    className="passport-visa-stamp"
                    style={{ ['--stamp-angle' as string]: `${STAMP_ANGLES[idx % STAMP_ANGLES.length]}deg` }}
                  >
                    <small className="passport-visa-code">{stamp.code}</small>
                    <span className="passport-visa-label">{stamp.label}</span>
                    <em className="passport-visa-count">×{stamp.count}</em>
                  </span>
                ))}
              </div>
            ) : null}

            {shownStation || shownTrack ? (
              <div className="passport-card-highlight">
                <div className="passport-highlight-copy">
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
                <div className="passport-postmark-seal" aria-hidden="true">
                  <small>RADIOATLAS</small>
                  <strong>{selectedMonth ? selectedMonth.key : 'ATLAS'}</strong>
                  <span>{passport.serialCode.split('·')[1]?.trim() || 'WL'}</span>
                </div>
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
                  {item.collector ? (
                    <small>
                      {collectorUnlocked ? '✓' : t('passport.collectorBadge')}
                    </small>
                  ) : null}
                </button>
              ))}
            </div>

            {isStyleLocked ? (
              <div className="passport-unlock-banner" data-passport-unlock-banner>
                <div className="passport-unlock-copy">
                  <strong>{t('passport.collectorUnlockTitle')}</strong>
                  <p>{t('passport.collectorUnlockCopy')}</p>
                </div>
                <button
                  type="button"
                  className="passport-btn-primary passport-unlock-btn"
                  data-passport-unlock
                  disabled={unlocking}
                  onClick={() => { void handleUnlockCollector(); }}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d={LOCK_PATH} />
                  </svg>
                  <span>
                    {unlocking
                      ? t('passport.collectorUnlockBusy')
                      : t('passport.collectorUnlockCta', { stars: COLLECTOR_PASSPORT_STARS_PRICE })}
                  </span>
                </button>
              </div>
            ) : collectorUnlocked && activeStyleMeta.collector ? (
              <p className="passport-unlocked-note">{t('passport.collectorUnlocked')}</p>
            ) : (
              <p className="passport-free-note">{t('passport.freeNote')}</p>
            )}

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
                  <path d={isStyleLocked ? LOCK_PATH : DOWNLOAD_PATH} />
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

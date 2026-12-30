import { useEffect, useMemo, useRef, useState } from 'react';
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
  pollCollectorPurchaseStatus,
  restoreCollectorPassportAccess,
  startCollectorPassportCheckout
} from '../lib/passportBilling';
import { renderPassportPostcardPng } from '../lib/passportPostcardCanvas';
import { sharePassportPostcard } from '../lib/passportShare';
import { buildEquirectangularSvgPath, loadWorldRings, peekWorldRings } from '../lib/worldMapGeometry';
import { getApiBase } from '../lib/apiBase';
import { useLocale } from '../state/LocaleContext';
import { useLibrary, usePlayback, useShell } from '../state/RadioContext';
import { useSession } from '../state/SessionContext';
import type { StationLite } from '../types';
import './musical-passport.css';

type Props = {
  onBack: () => void;
};

type PaymentPhase = 'idle' | 'opening' | 'confirming' | 'pending-restore';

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
const REFRESH_PATH = 'M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5';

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
  const [landPath, setLandPath] = useState(() => {
    const cached = peekWorldRings();
    return cached ? buildEquirectangularSvgPath(cached, 360, 142) : '';
  });

  useEffect(() => {
    if (landPath) return;
    let alive = true;
    void loadWorldRings()
      .then((rings) => {
        if (alive) setLandPath(buildEquirectangularSvgPath(rings, 360, 142));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [landPath]);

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
        {landPath ? <path className="atlas-land" d={landPath} /> : null}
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

// Handcrafted 16-point geometric brass compass rose SVG for Brass & Ink edition
function BrassCompassRose() {
  const rays = Array.from({ length: 16 }, (_, i) => i * 22.5);
  return (
    <svg className="passport-brass-compass" viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r="52" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1" />
      <circle cx="60" cy="60" r="44" fill="none" stroke="currentColor" strokeOpacity="0.72" strokeWidth="1.2" strokeDasharray="2 4" />
      {rays.map((deg, idx) => {
        const major = idx % 4 === 0;
        const mid = idx % 2 === 0 && !major;
        const inner = major ? 6 : mid ? 16 : 26;
        return (
          <polygon
            key={deg}
            transform={`rotate(${deg} 60 60)`}
            points={`60,${inner} 64.5,58 60,60`}
            fill="currentColor"
            fillOpacity={major ? 0.9 : mid ? 0.6 : 0.32}
          />
        );
      })}
      {rays.map((deg, idx) => {
        const major = idx % 4 === 0;
        const mid = idx % 2 === 0 && !major;
        const inner = major ? 6 : mid ? 16 : 26;
        return (
          <polygon
            key={`l-${deg}`}
            transform={`rotate(${deg} 60 60)`}
            points={`60,${inner} 55.5,58 60,60`}
            fill="currentColor"
            fillOpacity={major ? 0.35 : 0.16}
          />
        );
      })}
      <circle cx="60" cy="60" r="6" fill="currentColor" />
      <circle cx="60" cy="60" r="2.6" fill="#0d1e20" />
    </svg>
  );
}

// Swiss typographic postage stamp SVG for Par Avion edition
function AirMailStamp({ serial }: { serial: string }) {
  return (
    <div className="passport-airmail-stamp" aria-hidden="true">
      <svg viewBox="0 0 84 96" className="passport-airmail-stamp-svg">
        <rect x="4" y="4" width="76" height="88" fill="#fdf6e6" stroke="#1d3b66" strokeWidth="1.4" />
        <line x1="11" y1="20" x2="73" y2="20" stroke="#b6362c" strokeWidth="1.2" />
        <text x="42" y="15" textAnchor="middle" fill="#1d3b66" fontSize="6.5" fontWeight="800" letterSpacing="1.2">
          AIR MAIL
        </text>
        <text x="42" y="54" textAnchor="middle" fill="#b6362c" fontFamily="Georgia, serif" fontSize="24" fontWeight="700">
          75
        </text>
        <text x="42" y="65" textAnchor="middle" fill="#1d3b66" fontSize="6.2" fontWeight="800" letterSpacing="1.4">
          STARS ★
        </text>
        <path d="M12 72h60v12H12z" fill="#1d3b66" />
        <text x="42" y="81" textAnchor="middle" fill="#fdf6e6" fontFamily="ui-monospace, monospace" fontSize="7" fontWeight="700" letterSpacing="1">
          {serial.split('·')[1]?.trim() || 'ATLAS'}
        </text>
        {/* Subtle postal cancellation waves */}
        <g fill="none" stroke="#1d3b66" strokeOpacity="0.28" strokeWidth="0.9">
          <path d="M0 32q12-4 24 0t24 0" />
          <path d="M0 37q12-4 24 0t24 0" />
          <path d="M0 42q12-4 24 0t24 0" />
        </g>
      </svg>
    </div>
  );
}

const STAMP_ANGLES = [-3.2, 2.4, -1.8, 3.0, -2.2, 1.9];
const POLL_MAX_ATTEMPTS = 10;
const POLL_INTERVAL_MS = 1500;

export function MusicalPassportView({ onBack }: Props) {
  const { t, locale } = useLocale();
  const { trackHistory, knownStations, favorites, recent } = useLibrary();
  const { queue, playStation } = usePlayback();
  const { setActiveSection, setGlobeFocusRegionId, notify } = useShell();
  const { profile, openAccountSheet, refreshSession } = useSession();

  const [style, setStyle] = useState<PassportStyleId>(() => readPassportStyle());
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [paymentPhase, setPaymentPhase] = useState<PaymentPhase>('idle');
  const [restoring, setRestoring] = useState(false);
  const [sessionUnlockedOverride, setSessionUnlockedOverride] = useState(false);

  const pollCancelledRef = useRef(false);
  useEffect(() => {
    pollCancelledRef.current = false;
    return () => {
      pollCancelledRef.current = true;
    };
  }, []);

  const collectorUnlocked = sessionUnlockedOverride || hasCollectorPassportAccess(profile);
  const activeStyleMeta = PASSPORT_STYLES.find((item) => item.id === style) ?? PASSPORT_STYLES[0]!;
  const isStyleLocked = activeStyleMeta.collector && !collectorUnlocked;

  useEffect(() => {
    if (collectorUnlocked && paymentPhase !== 'idle') {
      setPaymentPhase('idle');
    }
  }, [collectorUnlocked, paymentPhase]);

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

  const pollUntilConfirmed = async (purchaseId: string) => {
    const apiBase = getApiBase();
    setPaymentPhase('confirming');
    for (let attempt = 0; attempt < POLL_MAX_ATTEMPTS; attempt += 1) {
      if (pollCancelledRef.current) return;
      const status = await pollCollectorPurchaseStatus({
        apiBase,
        purchaseId,
        reconcile: attempt === 3 || attempt === 7
      });
      if (pollCancelledRef.current) return;
      if (status.unlocked) {
        setSessionUnlockedOverride(true);
        setPaymentPhase('idle');
        await refreshSession();
        notify(t('passport.collectorUnlockPaid'));
        return;
      }
      if (attempt < POLL_MAX_ATTEMPTS - 1) {
        await new Promise((resolve) => window.setTimeout(resolve, POLL_INTERVAL_MS));
      }
    }
    if (!pollCancelledRef.current) {
      setPaymentPhase('pending-restore');
      notify(t('passport.collectorUnlockPendingRestore'));
    }
  };

  const handleUnlockCollector = async () => {
    if (paymentPhase === 'opening' || paymentPhase === 'confirming' || paymentPhase === 'pending-restore') {
      return;
    }
    if (!profile) {
      notify(t('passport.collectorUnlockAuthHint'));
      openAccountSheet();
      return;
    }
    setPaymentPhase('opening');
    const result = await startCollectorPassportCheckout({
      apiBase: getApiBase()
    });
    if (pollCancelledRef.current) return;

    if (result.outcome === 'already-owned') {
      setSessionUnlockedOverride(true);
      setPaymentPhase('idle');
      await refreshSession();
      notify(t('passport.collectorUnlockAlreadyOwned'));
      return;
    }
    if (result.outcome === 'paid') {
      if (result.purchaseId) {
        await pollUntilConfirmed(result.purchaseId);
      } else {
        setPaymentPhase('pending-restore');
        await refreshSession();
      }
      return;
    }
    if (result.outcome === 'auth-required') {
      setPaymentPhase('idle');
      notify(t('passport.collectorUnlockAuthHint'));
      openAccountSheet();
      return;
    }
    if (result.outcome === 'opened') {
      setPaymentPhase('pending-restore');
      notify(t('passport.collectorUnlockOpened'));
      return;
    }
    setPaymentPhase('idle');
    if (result.outcome === 'cancelled') {
      notify(t('passport.collectorUnlockCancelled'));
    } else {
      notify(t('passport.collectorUnlockUnavailable'));
    }
  };

  const handleRestore = async () => {
    if (restoring) return;
    if (!profile) {
      notify(t('passport.collectorUnlockAuthHint'));
      openAccountSheet();
      return;
    }
    setRestoring(true);
    try {
      const result = await restoreCollectorPassportAccess({ apiBase: getApiBase() });
      if (pollCancelledRef.current) return;
      if (result.error === 'auth-required') {
        notify(t('passport.collectorUnlockAuthHint'));
        openAccountSheet();
      } else if (result.unlocked) {
        setSessionUnlockedOverride(true);
        setPaymentPhase('idle');
        await refreshSession();
        notify(t('passport.collectorUnlockRestoreFound'));
      } else if (result.error === 'unavailable') {
        notify(t('passport.collectorUnlockUnavailable'));
      } else {
        notify(t('passport.collectorUnlockRestoreEmpty'));
      }
    } finally {
      if (!pollCancelledRef.current) setRestoring(false);
    }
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

  const renderPostcardBlob = () =>
    renderPassportPostcardPng(passport, {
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

  const handleShare = async () => {
    if (sharing) return;
    if (isStyleLocked) {
      notify(t('passport.collectorLockedDownload', { stars: COLLECTOR_PASSPORT_STARS_PRICE }));
      return;
    }
    setSharing(true);
    try {
      const blob = await renderPostcardBlob();
      const text = formatPassportShareText(passport, selectedMonth, locale);
      const outcome = await sharePassportPostcard({
        blob,
        filename: `radioatlas-passport-${selectedMonth?.key || 'all'}-${style}.png`,
        title: t('passport.title'),
        text,
        apiBase: getApiBase()
      });
      if (outcome === 'bot-photo') notify(t('passport.shareSentToBot'));
      else if (outcome === 'clipboard') notify(t('toast.linkCopied'));
      else if (outcome === 'native-file' || outcome === 'telegram-image-url' || outcome === 'telegram' || outcome === 'web-share' || outcome === 'opened') {
        notify(t('toast.shareOpened'));
      } else if (outcome === 'failed') {
        notify(t('toast.shareFailed'));
      }
    } finally {
      setSharing(false);
    }
  };

  const handleDownload = async () => {
    if (downloading) return;
    if (isStyleLocked) {
      notify(t('passport.collectorLockedDownload', { stars: COLLECTOR_PASSPORT_STARS_PRICE }));
      return;
    }
    setDownloading(true);
    try {
      const blob = await renderPostcardBlob();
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

  const buyDisabled = paymentPhase !== 'idle';
  const buyLabel =
    paymentPhase === 'opening'
      ? t('passport.collectorUnlockBusy')
      : paymentPhase === 'confirming'
        ? t('passport.collectorUnlockConfirming')
        : paymentPhase === 'pending-restore'
          ? t('passport.collectorUnlockConfirming')
          : t('passport.collectorUnlockCta', { stars: COLLECTOR_PASSPORT_STARS_PRICE });

  const renderCardBody = () => {
    if (style === 'obi-strip') {
      return (
        <section
          className="passport-card passport-edition-obi"
          data-passport-card
          data-passport-style={style}
          aria-label={t('passport.cardLabel')}
        >
          <aside className="passport-obi-band" aria-hidden="true">
            <span className="passport-obi-vert">RADIOATLAS · 33⅓ RPM · STEREO</span>
            <strong className="passport-obi-code">{passport.serialCode.split('·')[1]?.trim() || 'JP'}</strong>
          </aside>
          <div className="passport-obi-vinyl" aria-hidden="true">
            <div className="passport-obi-vinyl-label">
              <small>SIDE A</small>
              <strong>{shownFinds}</strong>
            </div>
          </div>
          <div className="passport-obi-inner">
            <div className="passport-card-top">
              <span className="passport-card-brand">PRESSING · {t('passport.styles.obiStrip').toUpperCase()}</span>
              <span className="passport-card-serial" data-passport-serial>{passport.serialCode}</span>
            </div>
            <h2 className="passport-obi-title">
              {selectedMonth ? selectedMonth.label : t('passport.title')}
            </h2>
            <div className="passport-obi-meta-grid">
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
            <div className="passport-obi-credits">
              <div className="passport-obi-credit-row">
                <small>A1 · {t('passport.topStationLabel').toUpperCase()}</small>
                <strong>{shownStation || '—'}</strong>
              </div>
              <div className="passport-obi-credit-row">
                <small>A2 · {t('passport.signatureTrackLabel').toUpperCase()}</small>
                <em>{shownTrack || '—'}</em>
              </div>
            </div>
            <PassportRouteAtlas points={shownRoutePoints} style={style} />
          </div>
        </section>
      );
    }

    if (style === 'air-mail') {
      return (
        <section
          className="passport-card passport-edition-airmail"
          data-passport-card
          data-passport-style={style}
          aria-label={t('passport.cardLabel')}
        >
          <div className="passport-airmail-chevron" aria-hidden="true" />
          <div className="passport-airmail-inner">
            <div className="passport-airmail-header">
              <div className="passport-airmail-kicker-box">
                <span className="passport-airmail-badge">PAR AVION · BY AIR MAIL</span>
                <span className="passport-card-serial" data-passport-serial>{passport.serialCode}</span>
                {selectedMonth ? (
                  <span className="passport-card-period" data-passport-period>{selectedMonth.label}</span>
                ) : null}
              </div>
              <AirMailStamp serial={passport.serialCode} />
            </div>

            <div className="passport-airmail-manifest">
              <div>
                <small>{countriesLabel}</small>
                <strong data-passport-stat-countries>{shownCountries}</strong>
              </div>
              <div>
                <small>{citiesLabel}</small>
                <strong data-passport-stat-cities>{shownCities}</strong>
              </div>
              <div>
                <small>{findsLabel}</small>
                <strong data-passport-stat-finds>{shownFinds}</strong>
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

            <div className="passport-airmail-stub">
              <div>
                <small>{t('passport.topStationLabel').toUpperCase()}</small>
                <strong>{shownStation || '—'}</strong>
              </div>
              <div>
                <small>{t('passport.signatureTrackLabel').toUpperCase()}</small>
                <em>{shownTrack || '—'}</em>
              </div>
            </div>
          </div>
          <div className="passport-airmail-chevron" aria-hidden="true" />
        </section>
      );
    }

    if (style === 'brass-atlas') {
      return (
        <section
          className="passport-card passport-edition-brass"
          data-passport-card
          data-passport-style={style}
          aria-label={t('passport.cardLabel')}
        >
          <span className="passport-brass-corner tl" aria-hidden="true" />
          <span className="passport-brass-corner tr" aria-hidden="true" />
          <span className="passport-brass-corner bl" aria-hidden="true" />
          <span className="passport-brass-corner br" aria-hidden="true" />
          <BrassCompassRose />

          <div className="passport-card-top">
            <span className="passport-card-brand">TELEGRAPH CHART · {t('passport.styles.brassAtlas').toUpperCase()}</span>
            <span className="passport-card-serial" data-passport-serial>{passport.serialCode}</span>
          </div>
          {selectedMonth ? (
            <span className="passport-card-period" data-passport-period>{selectedMonth.label}</span>
          ) : null}

          <div className="passport-brass-telemetry">
            <div>
              <small>LAT · {countriesLabel.toUpperCase()}</small>
              <strong data-passport-stat-countries>{String(shownCountries).padStart(2, '0')}</strong>
            </div>
            <div>
              <small>LON · {citiesLabel.toUpperCase()}</small>
              <strong data-passport-stat-cities>{String(shownCities).padStart(2, '0')}</strong>
            </div>
            <div>
              <small>LOG · {findsLabel.toUpperCase()}</small>
              <strong data-passport-stat-finds>{String(shownFinds).padStart(2, '0')}</strong>
            </div>
          </div>

          <PassportRouteAtlas points={shownRoutePoints} style={style} />

          <div className="passport-brass-footer">
            <div className="passport-brass-copy">
              <p>
                <small>{t('passport.topStationLabel').toUpperCase()}</small>
                <strong>{shownStation || '—'}</strong>
              </p>
              <p>
                <small>{t('passport.signatureTrackLabel').toUpperCase()}</small>
                <em>{shownTrack || '—'}</em>
              </p>
            </div>
            <div className="passport-brass-wax" aria-hidden="true">
              <small>ATLAS</small>
              <strong>★</strong>
            </div>
          </div>
        </section>
      );
    }

    return (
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
    );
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
          {renderCardBody()}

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
              <div
                className="passport-unlock-banner"
                data-passport-unlock-banner
                data-payment-phase={paymentPhase}
              >
                <div className="passport-unlock-copy">
                  <strong>{t('passport.collectorUnlockTitle')}</strong>
                  <p>
                    {paymentPhase === 'pending-restore'
                      ? t('passport.collectorUnlockPendingRestore')
                      : t('passport.collectorUnlockCopy')}
                  </p>
                </div>
                <div className="passport-unlock-actions">
                  <button
                    type="button"
                    className="passport-btn-primary passport-unlock-btn"
                    data-passport-unlock
                    disabled={buyDisabled}
                    onClick={() => { void handleUnlockCollector(); }}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d={LOCK_PATH} />
                    </svg>
                    <span>{buyLabel}</span>
                  </button>
                  <button
                    type="button"
                    className="passport-btn-ghost passport-restore-btn"
                    data-passport-restore
                    disabled={restoring}
                    onClick={() => { void handleRestore(); }}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d={REFRESH_PATH} />
                    </svg>
                    <span>
                      {restoring ? t('passport.collectorUnlockRestoring') : t('passport.collectorUnlockRestore')}
                    </span>
                  </button>
                </div>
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
                disabled={sharing}
                onClick={() => { void handleShare(); }}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d={isStyleLocked ? LOCK_PATH : SHARE_PATH} />
                </svg>
                <span>{sharing ? t('passport.shareSending') : t('passport.shareTelegram')}</span>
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

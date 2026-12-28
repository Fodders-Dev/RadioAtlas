import type { HomeMemory } from '../lib/homeMemory';
import { useLocale } from '../state/LocaleContext';
import './home-memory-card.css';

const pluralCategory = (count: number, locale: string): 'one' | 'few' | 'many' | 'other' => {
  try {
    const form = new Intl.PluralRules(locale).select(count);
    if (form === 'one' || form === 'few' || form === 'many') return form;
    return 'other';
  } catch {
    return 'other';
  }
};

type Props = {
  memory: HomeMemory;
  isPlaying: boolean;
  busy: boolean;
  error: boolean;
  onListen: () => void;
  onShowOnGlobe: () => void;
};

const PLAY_PATH = 'M8 5v14l11-7Z';
const PAUSE_PATH = 'M7 5h4v14H7zm6 0h4v14h-4z';
const PIN_PATH = 'M12 21s6-5.2 6-11a6 6 0 1 0-12 0c0 5.8 6 11 6 11Z';

export function HomeMemoryCard({ memory, isPlaying, busy, error, onListen, onShowOnGlobe }: Props) {
  const { t, locale } = useLocale();

  const ageLabel =
    memory.ageKind === 'days' && memory.daysAgo !== null
      ? t(`journal.memoryDaysAgo.${pluralCategory(memory.daysAgo, locale)}`, {
          count: memory.daysAgo.toLocaleString(locale)
        })
      : memory.ageKind === 'yesterday'
        ? t('journal.memoryYesterday')
        : memory.ageKind === 'today'
          ? t('journal.memoryToday')
          : '';

  const placeText = memory.placeLabel
    ? [memory.placeLabel, ageLabel].filter(Boolean).join(', ')
    : [memory.find.stationName, ageLabel].filter(Boolean).join(', ');

  const countText =
    memory.stationFindCount >= 2
      ? t(`journal.memoryStationFinds.${pluralCategory(memory.stationFindCount, locale)}`, {
          count: memory.stationFindCount.toLocaleString(locale)
        })
      : '';

  const globeAriaLabel = t('journal.memoryOnGlobeAria', {
    place: memory.placeLabel || memory.find.stationName
  });

  const actionLabel = busy
    ? t('journal.memoryActionLoading')
    : isPlaying
      ? t('journal.memoryActionLive')
      : t('journal.memoryAction');

  return (
    <section
      className="calm-section home-memory-card"
      data-home-memory
      data-memory-station={memory.find.stationId}
      data-memory-playing={isPlaying ? 'true' : undefined}
      aria-label={t('journal.memoryTitle')}
    >
      <svg className="home-memory-arc" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
        <circle cx="176" cy="96" r="46" />
        <circle cx="176" cy="96" r="76" />
        <circle cx="176" cy="96" r="106" />
        <circle cx="176" cy="96" r="4" className="home-memory-arc-dot" />
      </svg>

      <div className="home-memory-body">
        <h2 className="home-memory-headline">
          {memory.flagEmoji && memory.placeLabel ? (
            <span className="home-memory-flag">{memory.flagEmoji}</span>
          ) : null}
          <span>{placeText}</span>
        </h2>
        <p className="home-memory-track">
          <span>{t('journal.memoryCaughtPrefix')}</span>{' '}
          <em title={memory.find.track}>{memory.find.track}</em>
        </p>
        <p className="home-memory-meta">
          <strong>{memory.find.stationName}</strong>
          {countText ? <span> · {countText}</span> : null}
        </p>
        {error ? (
          <p className="home-memory-error" role="status">
            {t('journal.memoryUnavailable')}
          </p>
        ) : null}
      </div>

      <div className="home-memory-actions">
        <button
          type="button"
          className="home-memory-play"
          data-home-memory-play
          disabled={busy}
          aria-pressed={isPlaying}
          onClick={onListen}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d={isPlaying ? PAUSE_PATH : PLAY_PATH} />
          </svg>
          <span>{actionLabel}</span>
        </button>
        <button
          type="button"
          className="home-memory-globe"
          data-home-memory-globe
          aria-label={globeAriaLabel}
          onClick={onShowOnGlobe}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d={PIN_PATH} />
            <circle cx="12" cy="10" r="2.2" />
          </svg>
          <span>{t('journal.memoryOnGlobe')}</span>
        </button>
      </div>
    </section>
  );
}

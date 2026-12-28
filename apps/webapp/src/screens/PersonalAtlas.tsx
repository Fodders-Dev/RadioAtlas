import type { PersonalAtlasEntry } from '../lib/personalAtlas';
import { localizedCountry } from '../lib/countryName';
import { useLocale } from '../state/LocaleContext';
import { useTrackServiceOpener } from '../components/TrackServiceMenu';
import './personal-atlas.css';

type Props = {
  entries: PersonalAtlasEntry[];
  onFocus: (id: string) => void;
  placeIds: string[] | null;
  onAllFinds: () => void;
  countryFilter: string | null;
  onCountry: (country: string | null) => void;
};

export function PersonalAtlas({ entries, onFocus, placeIds, onAllFinds, countryFilter, onCountry }: Props) {
  const { t, locale } = useLocale();
  const { preferredService, preferredFullLabel, openTrackInService, pickerModal } = useTrackServiceOpener();
  const countries = [...new Set(entries.map((entry) => entry.country).filter(Boolean))];
  const visibleEntries = entries.filter(({ find, country }) =>
    placeIds ? placeIds.includes(find.stationId) : !countryFilter || country === countryFilter
  );

  return (
    <div className="personal-atlas" data-personal-atlas>
      {entries.length === 0 ? (
        <div className="personal-atlas-empty" data-personal-empty>
          <strong>{t('mapExplorer.personalEmptyTitle')}</strong>
          <p>{t('mapExplorer.personalEmptyCopy')}</p>
        </div>
      ) : (
        <>
          <div className="personal-atlas-intro">
            <strong className="personal-atlas-kicker">{t('mapExplorer.personalKicker')}</strong>
          </div>
          {placeIds ? (
            <button type="button" className="personal-atlas-back" onClick={onAllFinds}>{t('mapExplorer.personalAll')}</button>
          ) : null}
          {!placeIds && countries.length > 1 ? (
            <div className="personal-atlas-countries" role="group" aria-label={t('mapExplorer.personalCountries')}>
              <button type="button" aria-pressed={!countryFilter} onClick={() => onCountry(null)}>{t('mapExplorer.personalAllShort')}</button>
              {countries.map((country) => (
                <button type="button" key={country} aria-pressed={countryFilter === country} onClick={() => onCountry(countryFilter === country ? null : country)}>
                  {localizedCountry({ country }, locale)}
                </button>
              ))}
            </div>
          ) : null}
          {visibleEntries.length === 0 ? <p className="personal-atlas-filter-empty">{t('mapExplorer.personalFilterEmpty')}</p> : null}
          <ol className="personal-atlas-list">
            {visibleEntries.map(({ find, point, country }) => {
              const date = new Date(find.timestamp);
              const dateLabel = Number.isFinite(find.timestamp) && find.timestamp > 0 && Number.isFinite(date.getTime())
                ? date.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
                : '';
              const countryLabel = country ? localizedCountry({ country }, locale) : '';
              return (
                <li key={find.id} className="personal-atlas-card" data-find-id={find.id} data-located={point ? 'true' : 'false'}>
                  <div className="personal-atlas-copy">
                    <strong>{find.track}</strong>
                    <span>{find.stationName}</span>
                    <small>{[point?.cityLocation ? `${point.cityLocation.name} · ${t('mapExplorer.byCity')}` : '', countryLabel || t('mapExplorer.personalPlaceUnknown'), dateLabel].filter(Boolean).join(' · ')}</small>
                  </div>
                  <div className="personal-atlas-actions">
                    {point ? (
                      <button type="button" className="personal-atlas-map" onClick={() => onFocus(find.stationId)} aria-label={t('mapExplorer.personalShowOnMap', { name: find.stationName })}>
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s6-5.2 6-11a6 6 0 1 0-12 0c0 5.8 6 11 6 11Z" /><circle cx="12" cy="10" r="2.1" /></svg>
                        <span>{t('mapExplorer.personalMapAction')}</span>
                      </button>
                    ) : null}
                    <button type="button" className="personal-atlas-service" onClick={() => openTrackInService(find.track)}>
                      {preferredService ? t('mapExplorer.personalOpenWith', { service: preferredFullLabel || '' }) : t('mapExplorer.personalOpen')}
                      <span aria-hidden="true">↗</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
      {pickerModal}
    </div>
  );
}

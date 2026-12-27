import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  buildMusicServiceLinks,
  MUSIC_SERVICE_UI_ORDER,
  SERVICE_MONOGRAM,
  SERVICE_SHORT_LABELS,
  type MusicServiceId
} from '../lib/musicServiceLinks';
import { filterFinds, groupFinds, monthGroupLabel, type FindGroup } from '../lib/findGroups';
import {
  PREFERRED_MUSIC_SERVICE_EVENT,
  readPreferredMusicService,
  writePreferredMusicService
} from '../lib/preferredMusicService';
import { makeDeepLink, openLinkOrFallback, shareStationLink, triggerHaptic } from '../lib/telegram';
import { reportFindAction } from '../lib/findActions';
import { useDialog } from '../lib/useDialog';
import { useLocale } from '../state/LocaleContext';
import { useCatalog } from '../state/CatalogContext';
import { usePlayback } from '../state/RadioContext';
import type { StationLite } from '../types';
import type { TrackHistoryItem } from '../state/radio/types';
import './FindsListSearchReveal.css';

const loadCalmSourceSheet = () => import('../screens/CalmSourceSheet');
const CalmSourceSheet = lazy(() => loadCalmSourceSheet().then((module) => ({ default: module.CalmSourceSheet })));

/**
 * «Находки» — the saved finds, and the screen that gives them a life after air.
 *
 * Shape decided with the owner against mockups at 390x844 before any code:
 *
 *  - ONE page scroll. The previous version put the list in a
 *    `max-height: min(420px, 55vh); overflow: auto` box, so finds scrolled
 *    inside a page that also scrolled.
 *  - Search is PERMANENT, not revealed past some count. A screen that grows a
 *    new control at the fifteenth find is a screen that behaves differently for
 *    reasons the person cannot see.
 *  - Time headings coarsen with age (today, yesterday, this week, then months)
 *    so two hundred finds do not become a second wall made of dates.
 *  - The row is for READING; leaving the app is one explicit 44x44 control that
 *    names where it goes. The whole row was the other candidate and was
 *    rejected: a 362x60 target whose only job is to leave RadioAtlas, sitting
 *    in a list you scroll with a thumb, and leaving can kill the stream.
 *  - Delete lives behind «⋮» and asks. Undo would be kinder, but it needs an
 *    actionable snackbar this app does not have, and building one for a
 *    secondary action is not what this lane is for.
 */

type FindsListProps = {
  finds: TrackHistoryItem[];
  onRemove: (id: string) => void;
  selectedFindId?: string | null;
};

const KebabGlyph = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <circle cx="12" cy="5" r="1.8" />
    <circle cx="12" cy="12" r="1.8" />
    <circle cx="12" cy="19" r="1.8" />
  </svg>
);

/** A portal'd overlay. Same idiom as the station dialogs — scrim, focus trap,
 *  and `document.body` so nothing inside the library's stacking context clips
 *  it and no fixed dock covers it. */
const FindOverlay = ({
  title,
  subtitle,
  onClose,
  children,
  testid,
  restoreFocusTo
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  testid: string;
  restoreFocusTo?: () => HTMLElement | null;
}) => {
  const rootRef = useRef<HTMLDivElement>(null);
  useDialog(rootRef, { isOpen: true, onClose, restoreFocusTo });
  const { t } = useLocale();
  return createPortal(
    <div className="finds-overlay" role="dialog" aria-modal="true" ref={rootRef} data-testid={testid}>
      <button
        className="finds-overlay-scrim"
        type="button"
        onClick={onClose}
        aria-label={t('common.close')}
        data-dialog-backdrop
      />
      <div className="finds-overlay-card">
        <div className="finds-overlay-head">
          <div className="finds-overlay-title">{title}</div>
          {subtitle ? <div className="finds-overlay-sub">{subtitle}</div> : null}
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
};

export const FindsList = ({ finds, onRemove, selectedFindId = null }: FindsListProps) => {
  const { t, locale } = useLocale();
  const [query, setQuery] = useState('');
  const [preferred, setPreferred] = useState<MusicServiceId | null>(null);
  const [serviceBarOpen, setServiceBarOpen] = useState(false);
  // Which find is waiting on a service choice, and whether that choice is a
  // one-off («открыть в другом сервисе») or the first-ever pick that gets kept.
  const [picking, setPicking] = useState<{ find: TrackHistoryItem; remember: boolean } | null>(null);
  const [menuFor, setMenuFor] = useState<TrackHistoryItem | null>(null);
  const [confirming, setConfirming] = useState<TrackHistoryItem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sourceStation, setSourceStation] = useState<StationLite | null>(null);
  const [sourceLookup, setSourceLookup] = useState<'idle' | 'loading' | 'unavailable'>('idle');
  const lookupSequence = useRef(0);
  const sourceFindRef = useRef<TrackHistoryItem | null>(null);
  const moreTrigger = useRef<HTMLButtonElement | null>(null);
  const findRowRefs = useRef(new Map<string, HTMLDivElement>());
  const findsSearchRef = useRef<HTMLInputElement | null>(null);
  const revealedFindId = useRef<string | null>(null);
  const { getStationById, fetchStationById } = useCatalog();
  const { queue, playStation } = usePlayback();

  useEffect(() => () => { lookupSequence.current += 1; }, []);
  useEffect(() => {
    if (!menuFor) {
      lookupSequence.current += 1;
      setSourceLookup('idle');
    }
  }, [menuFor]);

  const closeFindMenu = () => {
    lookupSequence.current += 1;
    setSourceLookup('idle');
    setMenuFor(null);
  };

  const openSourceFromFind = async (find: TrackHistoryItem) => {
    const sequence = ++lookupSequence.current;
    setSourceLookup('loading');
    try {
      const cached = getStationById(find.stationId);
      const station = cached?.stationuuid === find.stationId
        ? cached
        : await fetchStationById(find.stationId);
      if (sequence !== lookupSequence.current) return;
      if (!station || station.stationuuid !== find.stationId) {
        setSourceLookup('unavailable');
        return;
      }
      // Keep the menu's visible loading/cancel state until the lazy source
      // sheet code is ready. A cancelled lookup must not surface it later.
      await loadCalmSourceSheet();
      if (sequence !== lookupSequence.current) return;
      setMenuFor(null);
      setSourceLookup('idle');
      sourceFindRef.current = find;
      setSourceStation(station);
    } catch {
      if (sequence === lookupSequence.current) setSourceLookup('unavailable');
    }
  };

  const playSource = (station: StationLite) => {
    const queuedIndex = queue.items.findIndex((item) => item.stationuuid === station.stationuuid);
    if (queuedIndex >= 0) {
      queue.playAtIndex(queuedIndex);
    } else {
      playStation(station, { sourceId: 'library-find-source' });
    }
  };

  const closeSource = () => {
    setSourceStation(null);
    sourceFindRef.current = null;
    // Native dialog close can restore focus to its removed opener (the menu
    // action). Return to the still-mounted row control after the sheet closes.
    window.setTimeout(() => {
      const trigger = moreTrigger.current;
      if (trigger?.isConnected && !trigger.closest('[hidden]')) trigger.focus({ preventScroll: true });
    }, 0);
  };

  // Read once on mount rather than during render: `localStorage` can throw, and
  // a render that throws in a private window would take the whole tab down.
  useEffect(() => {
    const sync = () => setPreferred(readPreferredMusicService());
    sync();
    window.addEventListener(PREFERRED_MUSIC_SERVICE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PREFERRED_MUSIC_SERVICE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 2600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const searching = query.trim().length > 0;
  const matches = useMemo(() => {
    return filterFinds(finds, query);
  }, [finds, query]);
  useEffect(() => {
    if (!selectedFindId) {
      revealedFindId.current = null;
      return;
    }
    if (revealedFindId.current === selectedFindId) return;
    const frame = window.requestAnimationFrame(() => {
      const row = findRowRefs.current.get(selectedFindId);
      const find = finds.find((item) => item.id === selectedFindId);
      const trigger = row?.querySelector<HTMLButtonElement>('[data-find-more]') ?? null;
      if (!row || !trigger || !find) return;
      // Consume only after the mounted row and its action are available. This
      // lets StrictMode's effect cleanup cancel its first frame safely.
      row?.scrollIntoView({ behavior: 'auto', block: 'center' });
      moreTrigger.current = trigger;
      revealedFindId.current = selectedFindId;
      trigger.focus({ preventScroll: true });
      setMenuFor(find);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [finds, selectedFindId]);
  // ⚠ `Date.now()` is read ONCE per render pass and handed in, so every row in
  // one paint is grouped against the same instant. Reading the clock per item
  // would let a find cross midnight halfway down the list.
  const groups: FindGroup[] = useMemo(
    () => (searching ? [] : groupFinds(matches, Date.now())),
    [matches, searching]
  );

  const groupTitle = (group: FindGroup) => {
    if (group.key === 'today') return t('finds.groups.today');
    if (group.key === 'yesterday') return t('finds.groups.yesterday');
    if (group.key === 'week') return t('finds.groups.week');
    return monthGroupLabel(group.monthStart || 0, Date.now(), locale);
  };

  /**
   * How much of the moment a row has to repeat.
   *
   * ⚠ Under «СЕГОДНЯ», printing «4 сент., 23:36» says the same thing twice —
   * the heading already fixed the day. So a row carries only what its heading
   * does not: the clock under today/yesterday, the date under the coarser
   * buckets. Search results get the full date, because a flat result list has
   * no heading to lean on.
   */
  const rowTime = (at: number, scope: 'time' | 'date') =>
    new Date(at).toLocaleString(
      locale,
      scope === 'time'
        ? { hour: '2-digit', minute: '2-digit' }
        : { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
    );

  const openIn = (find: TrackHistoryItem, service: MusicServiceId) => {
    const link = buildMusicServiceLinks(find.track).find((item) => item.service === service);
    if (!link) {
      // `cleanTrackQuery` refused the title — station advertising, a placeholder.
      // Say so instead of opening a search for nothing.
      setNotice(t('finds.notSearchable'));
      return;
    }
    triggerHaptic();
    reportFindAction(find, 'service', 'list');
    openLinkOrFallback(link.url);
  };

  const shareFind = async (find: TrackHistoryItem) => {
    setMenuFor(null);
    if (!find.stationId) {
      setNotice(t('toast.shareFailed'));
      return;
    }
    const botName = import.meta.env.VITE_TG_BOT as string | undefined;
    const url = botName
      ? makeDeepLink(botName, find.stationId)
      : `${window.location.origin}?station=station_${find.stationId}`;
    const title = `${find.track} · ${find.stationName} — ${t('finds.shareLive')}`;
    const text = `${find.track} · ${find.stationName}. ${t('finds.shareLive')}`;
    setNotice(null);
    let outcome: Awaited<ReturnType<typeof shareStationLink>>;
    try {
      outcome = await shareStationLink({ url, title, text }, { stopOnShareError: true });
    } catch {
      setNotice(t('toast.shareFailed'));
      return;
    }
    if (outcome === 'cancelled') return;
    if (outcome === 'telegram' || outcome === 'opened') setNotice(t('toast.shareOpened'));
    else if (outcome === 'web-share') setNotice(t('toast.shareDialog'));
    else if (outcome === 'clipboard') setNotice(t('toast.linkCopied'));
    else setNotice(t('toast.shareFailed'));
  };

  const chooseService = (service: MusicServiceId) => {
    const pending = picking;
    setPicking(null);
    if (!pending) return;
    // Remember ONLY the first-ever pick. «Открыть в другом сервисе» is a one-off
    // by the owner's decision: moving the default silently would make a single
    // curious tap redefine every future tap.
    if (pending.remember) {
      writePreferredMusicService(service);
      setPreferred(service);
    }
    openIn(pending.find, service);
  };

  const onServiceButton = (find: TrackHistoryItem) => {
    if (preferred) {
      openIn(find, preferred);
      return;
    }
    setPicking({ find, remember: true });
  };

  const copyFind = async (find: TrackHistoryItem) => {
    setMenuFor(null);
    // ⚠ The defect this replaces: `onClick={() => navigator.clipboard.writeText(...)}`
    // with no await, no catch and no feedback — not even on success. The same
    // class of silent failure 0.1a fixed on the catch itself.
    try {
      await navigator.clipboard.writeText(find.track);
      setNotice(t('finds.copied'));
    } catch {
      setNotice(t('finds.copyFailed'));
    }
  };

  const confirmRemove = () => {
    const target = confirming;
    setConfirming(null);
    if (!target) return;
    onRemove(target.id);
    setNotice(t('finds.removed'));
  };

  const renderRow = (find: TrackHistoryItem, scope: 'time' | 'date' = 'date') => (
    <div
      className={`find-row${selectedFindId === find.id ? ' find-row-library-selected' : ''}`}
      key={find.id}
      ref={(element) => {
        if (element) findRowRefs.current.set(find.id, element);
        else findRowRefs.current.delete(find.id);
      }}
      data-find-row={find.id}
      data-library-search-selection={selectedFindId === find.id ? '' : undefined}
      aria-current={selectedFindId === find.id ? 'location' : undefined}
    >
      <div className="find-row-body">
        <div className="find-row-track" title={find.track}>
          {find.track}
        </div>
        <div className="find-row-source">
          {find.stationName} · {rowTime(find.timestamp, scope)}
        </div>
      </div>
      <button
        className="find-row-service"
        type="button"
        data-find-service
        onClick={() => onServiceButton(find)}
        aria-label={
          preferred
            ? t('finds.openInNamed', { service: t(`finds.services.${preferred}`) })
            : t('finds.chooseService')
        }
      >
        {preferred ? (
          <>
            <span aria-hidden="true">{SERVICE_SHORT_LABELS[preferred]}</span>
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M7 17 17 7M9 7h8v8" />
            </svg>
          </>
        ) : (
          <span aria-hidden="true">♪</span>
        )}
      </button>
      <button
        className="find-row-more"
        type="button"
        data-find-more
        onClick={(event) => {
          moreTrigger.current = event.currentTarget;
          lookupSequence.current += 1;
          setSourceLookup('idle');
          setMenuFor(find);
        }}
        aria-label={t('finds.moreFor', { track: find.track })}
      >
        <KebabGlyph />
      </button>
    </div>
  );

  return (
    <div className="finds-surface">
      <label className="finds-search">
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          ref={findsSearchRef}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('finds.searchPlaceholder')}
          aria-label={t('finds.searchPlaceholder')}
          data-finds-search
        />
      </label>

      <div className="finds-service-bar" data-finds-service-bar>
        <div className="finds-service-bar-head">
          <span className="finds-service-bar-label">{t('finds.defaultServiceBar')}</span>
          <button
              type="button"
              className="finds-service-toggle"
              data-finds-service-toggle
              aria-expanded={serviceBarOpen}
              onClick={() => setServiceBarOpen((open) => !open)}
            >
              <span>{preferred ? SERVICE_SHORT_LABELS[preferred] : t('finds.chooseService')}</span>
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
        </div>
        {serviceBarOpen ? (
          <div className="finds-service-bar-chips" role="group" aria-label={t('finds.defaultServiceBar')}>
            {MUSIC_SERVICE_UI_ORDER.map((service) => {
              const active = preferred === service;
              return (
                <button
                  key={service}
                  type="button"
                  className={`finds-service-chip${active ? ' is-active' : ''}`}
                  data-finds-default-service={service}
                  aria-pressed={active}
                  onClick={() => {
                    writePreferredMusicService(service);
                    setPreferred(service);
                    setServiceBarOpen(false);
                    triggerHaptic();
                  }}
                >
                  <span>{SERVICE_SHORT_LABELS[service]}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      {notice ? (
        <div className="library-inline-toast" role="status">
          {notice}
        </div>
      ) : null}

      {matches.length === 0 ? (
        <div className="empty-state library-empty-state">
          <div className="library-empty-title">
            {searching ? t('finds.searchEmpty') : t('finds.empty')}
          </div>
          {searching ? null : (
            <div className="section-subtitle">{t('finds.emptyHint')}</div>
          )}
        </div>
      ) : searching ? (
        // Searching flattens the list: a result set has no useful relationship
        // to «вчера», and headings over three scattered matches are furniture.
        <div className="finds-list" data-finds-list>
          {/* Flat results carry the full date: there is no heading above them
              to say when, which is exactly why the scope differs here. */}
          {matches.map((item) => renderRow(item, 'date'))}
        </div>
      ) : (
        <div className="finds-list" data-finds-list>
          {groups.map((group) => (
            <div className="finds-group" key={group.id}>
              <div className="finds-group-head">
                <span>{groupTitle(group)}</span>
                <span className="finds-group-count">{group.items.length}</span>
              </div>
              {group.items.map((item) =>
                renderRow(item, group.key === 'today' || group.key === 'yesterday' ? 'time' : 'date')
              )}
            </div>
          ))}
        </div>
      )}

      {picking ? (
        <FindOverlay
          testid="finds-service-picker"
          title={
            picking.remember
              ? t('finds.pickerTitle')
              : preferred
                ? t('finds.pickerOtherTitle')
                : t('finds.openInService')
          }
          subtitle={picking.remember ? t('finds.pickerHint') : undefined}
          onClose={() => setPicking(null)}
        >
          <div className="finds-overlay-list">
            {(() => {
              const links = buildMusicServiceLinks(picking.find.track);
              const byId = new Map(links.map((item) => [item.service, item]));
              const ordered = MUSIC_SERVICE_UI_ORDER.map((id) => byId.get(id)).filter(
                (item): item is NonNullable<typeof item> => Boolean(item)
              );
              return ordered.map((link) => (
                <button
                  key={link.service}
                  className="finds-overlay-option"
                  type="button"
                  data-find-service-option={link.service}
                  onClick={() => chooseService(link.service)}
                >
                  <span className="finds-overlay-mono" aria-hidden="true">
                    {SERVICE_MONOGRAM[link.service]}
                  </span>
                  <span>{t(`finds.services.${link.service}`)}</span>
                </button>
              ));
            })()}
          </div>
        </FindOverlay>
      ) : null}

      {menuFor ? (
        <FindOverlay
          testid="finds-row-menu"
          title={menuFor.track}
          subtitle={`${menuFor.stationName} · ${rowTime(menuFor.timestamp, 'date')}`}
          onClose={closeFindMenu}
          restoreFocusTo={() => moreTrigger.current}
        >
          <div className="finds-overlay-list">
            {menuFor.stationId ? (
              <>
                <button
                  className="finds-overlay-item"
                  type="button"
                  data-find-open-source
                  disabled={sourceLookup === 'loading'}
                  onClick={() => void openSourceFromFind(menuFor)}
                >
                  {t('finds.openSource')}
                </button>
                {sourceLookup === 'loading' ? (
                  <div className="finds-overlay-sub" role="status" aria-live="polite">{t('finds.sourceLoading')}</div>
                ) : null}
                {sourceLookup === 'unavailable' ? (
                  <div className="finds-overlay-sub" role="status">
                    <span>{t('finds.sourceUnavailable')}</span>
                    <button className="finds-overlay-item" type="button" data-find-source-retry onClick={() => void openSourceFromFind(menuFor)}>
                      {t('finds.sourceRetry')}
                    </button>
                  </div>
                ) : null}
                {sourceLookup === 'loading' ? (
                  <button className="finds-overlay-item" type="button" data-find-source-cancel onClick={closeFindMenu}>
                    {t('common.cancel')}
                  </button>
                ) : null}
              </>
            ) : null}
            <button
              className="finds-overlay-item"
              type="button"
              data-find-open-other
              onClick={() => {
                const find = menuFor;
                setMenuFor(null);
                setPicking({ find, remember: false });
              }}
            >
              {/* Before the first pick there is no «main» service, so «открыть
                  в ДРУГОМ» would be naming something that does not exist. */}
              {preferred ? t('finds.openInOther') : t('finds.openInService')}
            </button>
            {menuFor.stationId ? (
              <button
                className="finds-overlay-item"
                type="button"
                data-find-share
                onClick={() => void shareFind(menuFor)}
              >
                {t('finds.shareFind')}
              </button>
            ) : null}
            <button
              className="finds-overlay-item"
              type="button"
              data-find-copy
              onClick={() => void copyFind(menuFor)}
            >
              {t('common.copy')}
            </button>
            <button
              className="finds-overlay-item danger"
              type="button"
              data-find-delete
              onClick={() => {
                const find = menuFor;
                setMenuFor(null);
                setConfirming(find);
              }}
            >
              {/* `common.remove` is «Убрать» — softer than what this does. A
                  find is deleted, and the word has to say so. */}
              {t('finds.delete')}
            </button>
          </div>
        </FindOverlay>
      ) : null}

      {sourceStation ? (
        <Suspense fallback={null}>
          <CalmSourceSheet
            station={sourceStation}
            onClose={closeSource}
            onPlay={playSource}
            onPlayIntent={() => {
              const find = sourceFindRef.current;
              if (find) reportFindAction(find, 'station', 'list');
            }}
          />
        </Suspense>
      ) : null}

      {confirming ? (
        <FindOverlay
          testid="finds-delete-confirm"
          title={t('finds.deleteTitle')}
          subtitle={confirming.track}
          onClose={() => setConfirming(null)}
        >
          <div className="finds-confirm-actions">
            <button
              className="finds-confirm-btn"
              type="button"
              data-find-delete-cancel
              onClick={() => setConfirming(null)}
            >
              {t('common.cancel')}
            </button>
            <button
              className="finds-confirm-btn danger"
              type="button"
              data-find-delete-confirm
              onClick={confirmRemove}
            >
              {t('finds.delete')}
            </button>
          </div>
        </FindOverlay>
      ) : null}
    </div>
  );
};

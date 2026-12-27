import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  buildMusicServiceLinks,
  MUSIC_SERVICE_UI_ORDER,
  SERVICE_MONOGRAM,
  SERVICE_SHORT_LABELS,
  type MusicServiceId,
  type MusicServiceLink
} from '../lib/musicServiceLinks';
import {
  PREFERRED_MUSIC_SERVICE_EVENT,
  readPreferredMusicService,
  writePreferredMusicService
} from '../lib/preferredMusicService';
import { openLinkOrFallback, triggerHaptic } from '../lib/telegram';
import { useDialog } from '../lib/useDialog';
import { useLocale } from '../state/LocaleContext';

type PendingPick = {
  track: string;
  rememberDefault: boolean;
  onOpen?: () => void;
};

const orderServiceLinks = (links: MusicServiceLink[]): MusicServiceLink[] => {
  const byId = new Map(links.map((link) => [link.service, link]));
  const ordered: MusicServiceLink[] = [];
  for (const id of MUSIC_SERVICE_UI_ORDER) {
    const found = byId.get(id);
    if (found) ordered.push(found);
  }
  for (const link of links) {
    if (!ordered.includes(link)) ordered.push(link);
  }
  return ordered;
};

const TrackServiceModal = ({
  track,
  rememberDefault,
  onSelect,
  onClose
}: {
  track: string;
  rememberDefault: boolean;
  onSelect: (service: MusicServiceId) => void;
  onClose: () => void;
}) => {
  const rootRef = useRef<HTMLDivElement>(null);
  useDialog(rootRef, { isOpen: true, onClose });
  const { t } = useLocale();
  const links = orderServiceLinks(buildMusicServiceLinks(track));

  return createPortal(
    <div
      className="finds-overlay"
      role="dialog"
      aria-modal="true"
      ref={rootRef}
      data-testid="track-service-picker"
    >
      <button
        className="finds-overlay-scrim"
        type="button"
        onClick={onClose}
        aria-label={t('common.close')}
        data-dialog-backdrop
      />
      <div className="finds-overlay-card">
        <div className="finds-overlay-head">
          <div className="finds-overlay-title">
            {rememberDefault ? t('finds.pickerTitle') : t('finds.openInService')}
          </div>
          <div className="finds-overlay-sub">
            {track}
            {rememberDefault ? ` · ${t('finds.pickerHint')}` : ''}
          </div>
        </div>
        <div className="finds-overlay-list">
          {links.map((link) => (
            <button
              key={link.service}
              className="finds-overlay-option"
              type="button"
              data-track-service-option={link.service}
              onClick={() => onSelect(link.service)}
            >
              <span className="finds-overlay-mono" aria-hidden="true">
                {SERVICE_MONOGRAM[link.service]}
              </span>
              <span>{t(`finds.services.${link.service}`)}</span>
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
};

export const useTrackServiceOpener = () => {
  const { t } = useLocale();
  const [preferredService, setPreferredService] = useState<MusicServiceId | null>(() =>
    typeof window !== 'undefined' ? readPreferredMusicService() : null
  );
  const [pendingPick, setPendingPick] = useState<PendingPick | null>(null);

  useEffect(() => {
    const sync = () => setPreferredService(readPreferredMusicService());
    sync();
    window.addEventListener(PREFERRED_MUSIC_SERVICE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PREFERRED_MUSIC_SERVICE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const openDirect = useCallback((track: string, service: MusicServiceId): boolean => {
    const link = buildMusicServiceLinks(track).find((item) => item.service === service);
    if (!link) return false;
    triggerHaptic();
    openLinkOrFallback(link.url);
    return true;
  }, []);

  const selectDefaultService = useCallback((service: MusicServiceId) => {
    writePreferredMusicService(service);
    setPreferredService(service);
    triggerHaptic();
  }, []);

  const openTrackInService = useCallback(
    (
      track: string | null | undefined,
      options?: {
        service?: MusicServiceId;
        forcePicker?: boolean;
        onBeforeOpen?: () => void;
        onOpen?: () => void;
      }
    ) => {
      if (!track) return;
      const links = buildMusicServiceLinks(track);
      if (links.length === 0) return;

      options?.onBeforeOpen?.();

      if (options?.service) {
        if (openDirect(track, options.service)) options.onOpen?.();
        return;
      }

      const latestPreferred = readPreferredMusicService();
      if (latestPreferred !== preferredService) {
        setPreferredService(latestPreferred);
      }

      if (!options?.forcePicker && latestPreferred) {
        if (openDirect(track, latestPreferred)) options?.onOpen?.();
        return;
      }

      setPendingPick({
        track,
        rememberDefault: !latestPreferred,
        onOpen: options?.onOpen
      });
    },
    [openDirect, preferredService]
  );

  const handleModalSelect = useCallback(
    (service: MusicServiceId) => {
      const target = pendingPick;
      setPendingPick(null);
      if (!target) return;
      if (target.rememberDefault) {
        writePreferredMusicService(service);
        setPreferredService(service);
      }
      if (openDirect(target.track, service)) target.onOpen?.();
    },
    [openDirect, pendingPick]
  );

  const preferredShortLabel = preferredService ? SERVICE_SHORT_LABELS[preferredService] : null;
  const preferredFullLabel = preferredService ? t(`finds.services.${preferredService}`) : null;

  const pickerModal = pendingPick ? (
    <TrackServiceModal
      track={pendingPick.track}
      rememberDefault={pendingPick.rememberDefault}
      onSelect={handleModalSelect}
      onClose={() => setPendingPick(null)}
    />
  ) : null;

  return {
    preferredService,
    preferredShortLabel,
    preferredFullLabel,
    selectDefaultService,
    openTrackInService,
    pickerModal
  };
};

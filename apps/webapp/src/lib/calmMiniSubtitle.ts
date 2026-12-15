import type { PlayerStatus } from './useAudioPlayer';

export type CalmMiniCopyInput = {
  stationName: string;
  track: string | null | undefined;
  playerStatus: PlayerStatus;
  isPlaying: boolean;
  country?: string;
  genre?: string;
  labels: {
    error: string;
    buffering: string;
    paused: string;
    onAir: string;
  };
};

export type CalmMiniCopy = {
  title: string;
  subtitle: string;
};

/**
 * Resolves the two-line copy in `CalmMiniPlayer` without repeating the station
 * name twice when no live ICY track metadata is present:
 * - When a verified live `track` is present, `title` shows the track and
 *   `subtitle` credits `stationName` while playing.
 * - When no live `track` is present, `title` shows `stationName` and `subtitle`
 *   shows `country · genre` (or `labels.onAir` fallback) while playing.
 */
export const resolveCalmMiniCopy = ({
  stationName,
  track,
  playerStatus,
  isPlaying,
  country,
  genre,
  labels
}: CalmMiniCopyInput): CalmMiniCopy => {
  const cleanTrack = (track || '').trim();
  const cleanStation = stationName.trim();
  const title = cleanTrack || cleanStation;

  if (playerStatus === 'error') {
    return { title, subtitle: labels.error };
  }
  if (playerStatus === 'buffering') {
    return { title, subtitle: labels.buffering };
  }
  if (!isPlaying) {
    return { title, subtitle: labels.paused };
  }
  if (cleanTrack) {
    return { title, subtitle: cleanStation || labels.onAir };
  }
  const editorialMeta = [country?.trim(), genre?.trim()].filter(Boolean).join(' · ');
  return {
    title,
    subtitle: editorialMeta || labels.onAir
  };
};

import type { TrackHistoryItem } from '../state/radio/types';
import { reportProductEvent } from './productAnalytics';

export type FindAction = 'station' | 'service';
export type FindActionSurface = 'postcard' | 'list' | 'home';
export type FindAgeBucket = 'same_day' | 'day_1_7' | 'older' | 'unknown';

export const findAgeBucket = (timestamp: number, now = Date.now()): FindAgeBucket => {
  if (!Number.isFinite(timestamp) || !Number.isFinite(now) || timestamp <= 0) return 'unknown';
  const date = new Date(timestamp);
  const today = new Date(now);
  if (!Number.isFinite(date.getTime()) || date.getTime() > now) return 'unknown';
  const day = (value: Date) => Date.UTC(value.getFullYear(), value.getMonth(), value.getDate());
  const days = Math.floor((day(today) - day(date)) / 86_400_000);
  if (days === 0) return 'same_day';
  if (days <= 7) return 'day_1_7';
  return 'older';
};

export const reportFindAction = (
  find: Pick<TrackHistoryItem, 'timestamp'>,
  action: FindAction,
  surface: FindActionSurface
) => {
  const ageBucket = findAgeBucket(find.timestamp);
  reportProductEvent('find_action', { action, surface, ageBucket }, {
    // Fixed vocabulary bounds the local dedupe map; zero keeps every explicit
    // tap countable. No find identifier enters the key or payload.
    dedupeKey: `find_action:${action}:${surface}:${ageBucket}`,
    dedupeMs: 0
  });
};

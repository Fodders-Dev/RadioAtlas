import { describe, expect, it, vi } from 'vitest';
import { findAgeBucket, reportFindAction } from './findActions';

describe('find action analytics', () => {
  it('uses local calendar days and treats future or invalid times as unknown', () => {
    const now = new Date(2026, 8, 4, 0, 15).getTime();
    expect(findAgeBucket(new Date(2026, 8, 4, 23, 0).getTime(), now)).toBe('unknown');
    expect(findAgeBucket(new Date(2026, 8, 3, 23, 55).getTime(), now)).toBe('day_1_7');
    expect(findAgeBucket(new Date(2026, 8, 4, 0, 0).getTime(), now)).toBe('same_day');
    expect(findAgeBucket(new Date(2026, 7, 28, 23, 59).getTime(), now)).toBe('day_1_7');
    expect(findAgeBucket(new Date(2026, 7, 27, 0, 0).getTime(), now)).toBe('older');
    expect(findAgeBucket(Number.NaN, now)).toBe('unknown');
    expect(findAgeBucket(0, now)).toBe('unknown');
  });

  it('reports only bounded action metadata and keeps distinct actions independently deduped', async () => {
    vi.resetModules();
    const report = vi.fn();
    vi.doMock('./productAnalytics', () => ({ reportProductEvent: report }));
    const actions = await import('./findActions');
    const find = { timestamp: Date.now() };
    actions.reportFindAction(find, 'service', 'list');
    actions.reportFindAction(find, 'station', 'list');
    expect(report).toHaveBeenCalledTimes(2);
    expect(report).toHaveBeenNthCalledWith(1, 'find_action', {
      action: 'service', surface: 'list', ageBucket: 'same_day'
    }, expect.objectContaining({ dedupeKey: 'find_action:service:list:same_day', dedupeMs: 0 }));
    expect(report).toHaveBeenNthCalledWith(2, 'find_action', {
      action: 'station', surface: 'list', ageBucket: 'same_day'
    }, expect.objectContaining({ dedupeKey: 'find_action:station:list:same_day', dedupeMs: 0 }));
    vi.doUnmock('./productAnalytics');
  });
});

import { describe, expect, it } from 'vitest';
import { shouldReportSourcePlayIntent } from './CalmSourceSheet';

describe('source find play intent', () => {
  it('counts play and resume, but not pause or a buffering cancellation', () => {
    expect(shouldReportSourcePlayIntent({ isPlaying: false, isSourceBuffering: false })).toBe(true); // Play a different find while another source buffers
    expect(shouldReportSourcePlayIntent({ isPlaying: false, isSourceBuffering: false })).toBe(true); // Resume this paused find
    expect(shouldReportSourcePlayIntent({ isPlaying: true, isSourceBuffering: false })).toBe(false); // Pause this find
    expect(shouldReportSourcePlayIntent({ isPlaying: false, isSourceBuffering: true })).toBe(false); // Cancel this find's pending buffer
  });
});

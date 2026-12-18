import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { durationSince, formatDuration, timeAgo } from './format.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = new Date('2026-12-18T12:00:00Z');

describe('formatDuration', () => {
  it('shows minutes, hours and days', () => {
    expect(formatDuration(45 * MINUTE)).toBe('45m');
    expect(formatDuration(HOUR + 2 * MINUTE)).toBe('1h 2m');
    expect(formatDuration(DAY + HOUR + MINUTE)).toBe('1d 1h');
  });

  it('never shows less than 1 minute', () => {
    expect(formatDuration(0)).toBe('1m');
    expect(formatDuration(10_000)).toBe('1m');
  });

  it('shows a dash when there is no value', () => {
    expect(formatDuration(null)).toBe('—');
    expect(formatDuration(undefined)).toBe('—');
  });
});

describe('with a fixed "now"', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('durationSince', () => {
    it('is a duration, never words like "yesterday" or "just now"', () => {
      // The bug PR Reviewer found: "Open for" used timeAgo() and could read "yesterday".
      expect(durationSince(new Date(NOW - 30 * HOUR))).toBe('1d 6h');
      expect(durationSince(new Date(NOW - 20_000))).toBe('1m');
      expect(durationSince(new Date(NOW - 3 * HOUR - 15 * MINUTE))).toBe('3h 15m');
    });

    it('shows a dash when there is no value', () => {
      expect(durationSince(null)).toBe('—');
    });
  });

  describe('timeAgo', () => {
    it('says "just now" under a minute', () => {
      expect(timeAgo(new Date(NOW - 20_000))).toBe('just now');
    });

    it('picks the largest whole unit', () => {
      expect(timeAgo(new Date(NOW - 5 * MINUTE))).toMatch(/5 minutes/);
      expect(timeAgo(new Date(NOW - 3 * HOUR))).toMatch(/3 hours/);
      expect(timeAgo(new Date(NOW - 3 * DAY))).toMatch(/3 days/);
    });

    it('shows a dash when there is no value', () => {
      expect(timeAgo(null)).toBe('—');
    });
  });
});

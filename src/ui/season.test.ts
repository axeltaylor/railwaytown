import { describe, expect, it } from 'vitest';
import { isChristmasSeason, nextLocalMidnight } from './season';

describe('Christmas homepage season', () => {
  it.each([
    [2026, 10, 30, false],
    [2026, 11, 1, true],
    [2026, 11, 31, true],
    [2027, 0, 1, true],
    [2027, 0, 6, true],
    [2027, 0, 7, false],
    [2027, 6, 15, false],
    [2027, 11, 1, true],
  ])('uses the local date %i/%i/%i', (year, month, day, active) => {
    expect(isChristmasSeason(new Date(year, month, day, 0))).toBe(active);
    expect(isChristmasSeason(new Date(year, month, day, 23, 59, 59))).toBe(active);
  });

  it('refreshes at local midnight, including across the new year', () => {
    expect(nextLocalMidnight(new Date(2026, 11, 31, 23, 55))).toEqual(new Date(2027, 0, 1));
    const end = nextLocalMidnight(new Date(2027, 0, 6, 23, 55));
    expect(end).toEqual(new Date(2027, 0, 7));
    expect(isChristmasSeason(end)).toBe(false);
  });
});

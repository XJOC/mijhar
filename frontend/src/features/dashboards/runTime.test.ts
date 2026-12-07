import { describe, expect, it } from 'vitest';

import { formatRunTime } from './runTime';

describe('formatRunTime', () => {
  it('writes a 24-hour local time with seconds', () => {
    expect(formatRunTime(new Date(2024, 0, 2, 14, 5, 9).getTime())).toBe('14:05:09');
  });

  it('pads the morning hours', () => {
    expect(formatRunTime(new Date(2024, 0, 2, 7, 0, 0).getTime())).toBe('07:00:00');
  });
});

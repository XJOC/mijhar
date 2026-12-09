import { expect, test } from 'vitest';

import { conditionHolds, trackOf } from './trackGeometry';

test('the condition is strict: the limit itself does not hold it', () => {
  expect(conditionHolds(57, 50, 'gt')).toBe(true);
  expect(conditionHolds(50, 50, 'gt')).toBe(false);
  expect(conditionHolds(3, 10, 'lt')).toBe(true);
  expect(conditionHolds(10, 10, 'lt')).toBe(false);
});

test('above the limit with the condition holding: the fill stops at the limit and the stretch to the value is amber', () => {
  const track = trackOf(57, 50, 'gt');
  expect(track.fillTo).toBeCloseTo(track.limitPct);
  expect(track.stretch).toEqual({ from: track.limitPct, to: track.valuePct });
  expect(track.valuePct).toBeGreaterThan(track.limitPct);
});

test('below the limit and the condition "above": the fill reaches the value, the limit stands ahead, nothing is amber', () => {
  const track = trackOf(40, 50, 'gt');
  expect(track.fillTo).toBeCloseTo(track.valuePct);
  expect(track.stretch).toBeNull();
  expect(track.limitPct).toBeGreaterThan(track.valuePct);
});

test('below the limit with "below" holding: the stretch runs from the value to the limit', () => {
  const track = trackOf(3, 10, 'lt');
  expect(track.fillTo).toBeCloseTo(track.valuePct);
  expect(track.stretch).toEqual({ from: track.valuePct, to: track.limitPct });
});

test('past the limit with "below": the fill reaches the value and nothing is amber', () => {
  const track = trackOf(339_614, 280_000, 'lt');
  expect(track.fillTo).toBeCloseTo(track.valuePct);
  expect(track.stretch).toBeNull();
});

test('both ends stay on the track, whatever the sign or size of the numbers', () => {
  for (const [value, limit] of [[0, 0], [-5, 10], [10, -5], [1e9, 1], [1, 1e9]] as const) {
    const track = trackOf(value, limit, 'gt');
    for (const pct of [track.valuePct, track.limitPct, track.fillTo]) {
      expect(pct).toBeGreaterThanOrEqual(0);
      expect(pct).toBeLessThanOrEqual(100);
    }
  }
});

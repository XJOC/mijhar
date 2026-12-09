import { describe, expect, it } from 'vitest';

import { t } from '../../i18n';
import { agoWords, tileMeta } from './when';

const NOW = Date.parse('2026-12-09T12:00:00Z');

describe('agoWords', () => {
  it('reads the server time as UTC and gives the distance from now', () => {
    // An hour ago, not an hour ahead or a day: the same text as a time one hour before, and different from two hours.
    expect(agoWords('2026-12-09 11:00:00', NOW)).toBe(agoWords('2026-12-09 10:30:00', NOW + 30 * 60 * 1000));
    expect(agoWords('2026-12-09 11:00:00', NOW)).not.toBe(agoWords('2026-12-09 10:00:00', NOW));
  });
});

describe('tileMeta', () => {
  it('joins the card count and the change time with a dot', () => {
    const line = tileMeta({ card_count: 7, updated_at: '2026-12-08 12:00:00' }, NOW);
    expect(line).toContain('7');
    expect(line).toContain(' · ');
    expect(line).toContain(t('browse.updated').replace('{when}', '').trim());
  });
});

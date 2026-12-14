import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';

import { t } from '../../../i18n';
import { widthLabel } from '../../../i18n/list';
import { WIDTHS } from '../units';
import { InlineToolbar } from './ArrangeChrome';
import { slotPosition } from './ArrangeMode';
import { freeSlots, settle, type Box } from './placement';

const card: Box = { id: 2, col: 1, row: 1, width: 7, height: 3, heading: false };

function toolbar(selected?: Box, locked = false) {
  return renderToStaticMarkup(<InlineToolbar selected={selected} locked={locked} onSize={() => {}} onUndo={() => {}} canUndo={!locked} />);
}

describe('sizing directly on the board', () => {
  test('shows the gesture hint until a card is selected', () => {
    expect(toolbar()).toContain(t('arrange.hint'));
    expect(toolbar()).not.toContain('<select');
  });

  test('keeps the dragged width and all six proportions without duplicating a preset', () => {
    const custom = toolbar(card);
    expect(custom).toContain('value="7" selected=""');
    expect(custom).toContain('value="3" selected=""');
    for (const width of WIDTHS) {
      expect(custom).toContain(widthLabel(width));
    }
    expect(toolbar({ ...card, width: 12 }).match(/value="12"/g)).toHaveLength(1);
  });

  test('a tap near the end moves a half-width card without shrinking it to the slot', () => {
    const boxes = [{ ...card, width: 12 }];
    const target = freeSlots(boxes).find(({ col, row }) => col === 19 && row === 4);
    if (target === undefined) throw new Error('Missing last slot');
    expect(target.width).toBe(6);
    expect(settle(boxes, card.id, slotPosition(target))).toEqual([{ ...card, col: 13, row: 4, width: 12 }]);
  });

  test('headings only move, and a pending save locks both size selectors', () => {
    const heading = toolbar({ ...card, heading: true, width: 24, height: 1 });
    expect(heading).toContain(t('arrange.heading_note'));
    expect(heading).not.toContain('<select');
    expect(toolbar(card, true).match(/<select[^>]*disabled/g)).toHaveLength(2);
  });
});

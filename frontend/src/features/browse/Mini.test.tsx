import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { OutlineCard } from '../../api/navigation';
import { columnSpan, rowSpan } from '../dashboards/grid';
import { Mini } from './Mini';
import { cardsInView, markOf } from './miniMarks';

const OUTLINE: OutlineCard[] = [
  [1, 1, 'kpi'],
  [1, 1, 'kpi'],
  [2, 1, 'progress'],
  [3, 2, 'line'],
  [1, 2, 'pie'],
];

describe('Mini', () => {
  it('places every card with the classes the board uses', () => {
    const html = renderToStaticMarkup(<Mini outline={OUTLINE} layout="seamed" />);
    expect(html).toContain(`${columnSpan(3)} ${rowSpan(2)}`);
    expect(html).toContain(`${columnSpan(2)} ${rowSpan(1)}`);
    expect(html.match(/<i /g)).toHaveLength(OUTLINE.length);
  });

  it('is hidden from assistive technology: the name beside it says what it is', () => {
    expect(renderToStaticMarkup(<Mini outline={OUTLINE} layout="seamed" />)).toContain('aria-hidden="true"');
  });

  it('draws one sheet with hairlines or cards apart, as the organization chose', () => {
    const seamed = renderToStaticMarkup(<Mini outline={OUTLINE} layout="seamed" />);
    const spaced = renderToStaticMarkup(<Mini outline={OUTLINE} layout="spaced" />);
    expect(seamed).toContain('gap-px');
    expect(spaced).toContain('gap-1');
    expect(spaced).toContain('rounded-xs');
  });

  it('puts the first figure on the brand colour, and nothing when a chart comes first', () => {
    expect(renderToStaticMarkup(<Mini outline={[[4, 1, 'text'], ...OUTLINE]} layout="spaced" />).match(/bg-field/g)).toHaveLength(1);
    expect(renderToStaticMarkup(<Mini outline={[[3, 2, 'line'], ...OUTLINE]} layout="spaced" />)).not.toContain('bg-field');
  });

  it('draws an empty frame for a dashboard with no cards', () => {
    const html = renderToStaticMarkup(<Mini outline={[]} layout="seamed" />);
    expect(html).not.toContain('<i ');
    expect(html).toContain('aspect-[5/2]');
  });
});

describe('cardsInView', () => {
  const figure: OutlineCard = [6, 1, 'kpi'];
  const wide: OutlineCard = [24, 2, 'line'];

  it('keeps the cards that start in the first three rows, and drops what flows below them', () => {
    expect(cardsInView([figure, figure, figure, figure, wide, wide])).toEqual([figure, figure, figure, figure, wide]);
    expect(cardsInView([wide, [12, 2, 'bar'], [12, 2, 'hbar'], wide])).toHaveLength(3);
  });

  it('puts a card that does not fit beside the last one on the next free row', () => {
    expect(cardsInView([[16, 3, 'line'], [8, 1, 'kpi'], [8, 1, 'kpi'], [8, 1, 'kpi'], [8, 1, 'kpi']])).toHaveLength(4);
  });
});

describe('markOf', () => {
  it('gives each card type one mark', () => {
    expect(markOf('kpi')).toBe('figure');
    expect(markOf('gauge')).toBe('figure');
    expect(markOf('area')).toBe('line');
    expect(markOf('bar')).toBe('columns');
    expect(markOf('hbar')).toBe('bars');
    expect(markOf('funnel')).toBe('bars');
    expect(markOf('pie')).toBe('ring');
    expect(markOf('text')).toBe('rules');
  });
});

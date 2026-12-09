import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { OutlineCard } from '../../api/navigation';
import { columnSpan, rowSpan } from '../dashboards/grid';
import { Mini } from './Mini';
import { markOf } from './miniMarks';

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

  it('parts the cells with their own frames when the shape is spaced', () => {
    const seamed = renderToStaticMarkup(<Mini outline={OUTLINE} layout="seamed" />);
    const spaced = renderToStaticMarkup(<Mini outline={OUTLINE} layout="spaced" />);
    expect(seamed).toContain('gap-px');
    expect(spaced).toContain('gap-0.75');
    expect(spaced).toContain('border-seam-strong');
  });

  it('draws an empty frame for a dashboard with no cards', () => {
    const html = renderToStaticMarkup(<Mini outline={[]} layout="seamed" />);
    expect(html).not.toContain('<i ');
    expect(html).toContain('aspect-[5/2]');
  });
});

describe('markOf', () => {
  it('gives each card type one mark', () => {
    expect(markOf('kpi')).toBe('figure');
    expect(markOf('gauge')).toBe('figure');
    expect(markOf('area')).toBe('line');
    expect(markOf('funnel')).toBe('bars');
    expect(markOf('pie')).toBe('ring');
    expect(markOf('text')).toBe('rules');
  });
});

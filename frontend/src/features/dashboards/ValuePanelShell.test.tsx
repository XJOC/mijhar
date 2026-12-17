import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { ValuePanelShell } from './ValuePanelShell';
import { panelInset, positionValuePanel } from './valuePanelPosition';

describe.each(['ltr', 'rtl'] as const)('%s value panel', (direction) => {
  const rtl = direction === 'rtl';
  const row = rtl ? { left: 24, right: 1176 } : { left: 264, right: 1416 };

  function chip(start: number) {
    const left = rtl ? row.right - start - 150 : row.left + start;
    return { left, right: left + 150 };
  }

  test.each([260, 360, 560])('keeps the %i px panel aligned until it reaches the opposite edge', (width) => {
    // A single filter and its clear action occupy only part of the row.
    expect(panelInset(row, chip(0), width, rtl)).toBe(0);
    expect(panelInset(row, chip(400), width, rtl)).toBe(0);
    expect(panelInset(row, chip(1152 - width), width, rtl)).toBe(0);
    expect(panelInset(row, chip(1002), width, rtl)).toBe(150 - width);
    expect(panelInset(row, chip(-12), width, rtl)).toBe(12);
  });

  test('releases the offset after the sidebar closes or the list becomes short', () => {
    const narrow = rtl ? { left: 500, right: 1176 } : { left: 264, right: 940 };
    const anchor = chip(300.5);
    expect(panelInset(narrow, anchor, 560, rtl)).toBe(-184.5);
    expect(panelInset(row, anchor, 560, rtl)).toBe(0);
    expect(panelInset(narrow, anchor, 360, rtl)).toBe(0);
    expect(panelInset(narrow, anchor, 260, rtl)).toBe(0);
  });

  test('a panel wider than the available space starts at the content edge', () => {
    const small = rtl ? { left: 720, right: 1176 } : { left: 264, right: 720 };
    expect(panelInset(small, chip(200), 560, rtl)).toBe(-200);
  });
});

test.each([
  ['multi', 'w-140'], ['single', 'w-90'], ['short', 'w-65'],
] as const)('keeps the %s spacing and full-width phone sheet', (shape, width) => {
  const html = renderToStaticMarkup(
    <ValuePanelShell shape={shape} label="City" id="cities" onClose={() => undefined}>List</ValuePanelShell>,
  );
  expect(html).toContain(width);
  expect(html).toContain('top-full');
  expect(html).toContain('mt-1.5');
  expect(html).toContain('max-phone:fixed');
  expect(html).toContain('max-phone:inset-x-0');
  expect(html).toContain('max-phone:bottom-0');
  expect(html).toContain('max-phone:w-auto');
  expect(html).toContain('max-phone:max-h-[86vh]');
});

afterEach(() => { vi.unstubAllGlobals(); });

test.each(['ltr', 'rtl'])('resizing %s respects padding, scrollbar and the phone sheet', (direction) => {
  const rtl = direction === 'rtl';
  const style = {
    maxWidth: '',
    insetInlineStart: '',
    removeProperty(name: string) {
      if (name === 'max-width') this.maxWidth = '';
      if (name === 'inset-inline-start') this.insetInlineStart = '';
    },
  };
  const css = { position: 'absolute', direction, paddingLeft: '24px', paddingRight: '24px' };
  vi.stubGlobal('getComputedStyle', () => css);
  const row = {
    clientLeft: rtl ? 16 : 0,
    clientWidth: 504,
    getBoundingClientRect: () => ({ left: 240 }),
  };
  const chip = { getBoundingClientRect: () => ({ left: 464, right: 536 }) };
  const panel = { style, getBoundingClientRect: () => ({ width: Math.min(560, parseFloat(style.maxWidth)) }) };
  const place = () => positionValuePanel(panel as unknown as HTMLElement, row as unknown as HTMLElement, chip as unknown as Element);
  place();
  expect(style.maxWidth).toBe('456px');
  expect(style.insetInlineStart).toBe('-200px');
  css.position = 'fixed';
  place();
  expect(style.maxWidth).toBe('');
  expect(style.insetInlineStart).toBe('');
  css.position = 'absolute';
  row.clientWidth = 1200;
  place();
  expect(style.maxWidth).toBe('1152px');
  expect(style.insetInlineStart).toBe(rtl ? '-304px' : '0px');
});

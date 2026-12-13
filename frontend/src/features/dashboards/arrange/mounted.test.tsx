/*
 * Entering arrange mode, and dragging or sizing in it, must run no card again. A card runs when it mounts, and
 * React keeps it mounted while the types and keys on the way down to it stay the same, so that is what is checked.
 */
import { createElement, isValidElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { Widget } from '../../../api/types';
import { TabBoard } from '../TabBoard';
import { BoardHost } from './BoardHost';
import { createLookStore, type BoardLook, type LookStore } from './store';

// The board's own components are called as plain functions here, outside a renderer.
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useSyncExternalStore: (_: unknown, snapshot: () => unknown) => snapshot(),
  useRef: (current: unknown) => ({ current }),
  useLayoutEffect: () => undefined,
  useMemo: (make: () => unknown) => make(),
}));

function card(id: number, chart_type: Widget['chart_type']): Widget {
  return { id, dashboard_id: 3, tab_id: null, title: `w${String(id)}`, chart_type, body: 'x', visual_config: { x: null, y: [], money: [] }, position: id, width: chart_type === 'heading' ? 24 : 12, height: 1, col: null, row: null, project_id: 1 };
}

// Two boards with a heading between them, which arrange mode folds into one.
const CARDS = [card(1, 'kpi'), card(2, 'text'), card(3, 'heading'), card(4, 'table'), card(5, 'line')];

/** The path of types and keys down to each card, which is React's idea of whether it is the same card. */
function cardPaths(node: ReactNode, path: string, found: Map<number, { path: string; width: number }>): void {
  if (Array.isArray(node)) {
    node.forEach((child, index) => {
      const key = isValidElement(child) ? child.key : null;
      cardPaths(child, `${path}/${key ?? `#${String(index)}`}`, found);
    });
    return;
  }
  if (!isValidElement<Record<string, unknown>>(node)) {
    return;
  }
  const { type, props } = node;
  const here = `${path}:${typeof type === 'string' ? type : typeof type === 'function' ? type.name : typeof type === 'symbol' ? 'fragment' : 'memo'}`;
  const widget = props['widget'] as Widget | undefined;
  if (typeof type === 'object' && widget !== undefined) {
    found.set(widget.id, { path: here, width: props['width'] as number });
  } else if (typeof type === 'function') {
    cardPaths((type as (input: unknown) => ReactNode)(props), here, found);
  } else {
    cardPaths(props['children'] as ReactNode, here, found);
  }
}

function paths(store: LookStore, widgets: readonly Widget[] = CARDS) {
  const board = createElement(TabBoard, { widgets, layout: 'seamed', filters: {}, onClearFilters: undefined, admin: true, editable: true, savable: () => false, databaseName: () => null, store });
  const found = new Map<number, { path: string; width: number }>();
  cardPaths(createElement(BoardHost, { store, tabbed: false, children: board }), '', found);
  return found;
}

/** A look that moves every card and gives it another width and place in the reading order. */
function lookOf(width: number): BoardLook {
  return {
    stage: 'contents',
    before: null,
    grid: 'grid',
    after: null,
    settled: () => undefined,
    card: (id) => ({ width, height: 2, rank: 10 - id, overlay: null, frame: { className: 'x', style: { gridColumn: id }, 'data-arrange': id } }),
  };
}

describe('the cards through a visit to arrange mode', () => {
  it('stay where React keeps them, whatever the mode moves or sizes', () => {
    const store = createLookStore();
    const before = paths(store);
    expect([...before.keys()]).toEqual([1, 2, 4, 5]);
    for (const width of [6, 8, 12, 24]) {
      store.set(lookOf(width));
      const during = paths(store);
      for (const [id, { path }] of before) {
        expect(during.get(id)?.path).toBe(path);
        expect(during.get(id)?.width).toBe(width);
      }
    }
    store.set(null);
    expect(paths(store)).toEqual(before);
  });

  it('stay there when a save puts another card first', () => {
    const store = createLookStore();
    const [first, second, heading, fourth, fifth] = CARDS as [Widget, Widget, Widget, Widget, Widget];
    const before = paths(store);
    const after = paths(store, [second, first, heading, fifth, fourth]);
    for (const [id, { path }] of before) {
      expect(after.get(id)?.path).toBe(path);
    }
  });
});

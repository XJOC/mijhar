import { useLayoutEffect, useRef, useState } from 'react';

// The height of the "N more rows" line the list keeps free when it drops rows.
const MORE_ROOM = 26;

/** How many of the list's `[data-row]` children end within `room` pixels of the list's top. */
function rowsWithin(list: HTMLElement, room: number): number {
  const top = list.getBoundingClientRect().top;
  return [...list.querySelectorAll('[data-row]')].filter((row) => row.getBoundingClientRect().bottom - top <= room).length;
}

function fittingRows(list: HTMLElement): number {
  const all = list.querySelectorAll('[data-row]').length;
  return rowsWithin(list, list.clientHeight) === all ? all : Math.max(rowsWithin(list, list.clientHeight - MORE_ROOM), 1);
}

/**
 * How many whole rows fit in a list's height. Every row is drawn first and
 * measured before the browser paints, then the rows that do not fit are
 * dropped from the end, never cut in half (charts.md, "Horizontal bars").
 * `key` changes when the data or the cell's size does, which draws every row
 * and measures again; the count is null until then.
 */
export function useFittingRows<T extends HTMLElement>(key: string) {
  const ref = useRef<T>(null);
  const [rows, setRows] = useState<number | null>(null);
  const [seen, setSeen] = useState(key);
  if (seen !== key) {
    setSeen(key);
    setRows(null);
  }
  useLayoutEffect(() => {
    const list = ref.current;
    if (list !== null) {
      setRows(fittingRows(list));
    }
  }, [key]);
  return { ref, rows };
}

/**
 * Whether a scrolling list's rows are taller than it, measured with the roomy
 * layout before the browser paints. `key` changes with the data or the size,
 * which draws the roomy layout and measures again.
 */
export function useOverflowing<T extends HTMLElement>(key: string) {
  const ref = useRef<T>(null);
  const [overflowing, setOverflowing] = useState(false);
  const [seen, setSeen] = useState(key);
  if (seen !== key) {
    setSeen(key);
    setOverflowing(false);
  }
  useLayoutEffect(() => {
    const list = ref.current;
    if (list !== null) {
      setOverflowing(list.scrollHeight > list.clientHeight + 1);
    }
  }, [key]);
  return { ref, overflowing };
}

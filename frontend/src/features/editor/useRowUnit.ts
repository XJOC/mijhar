import { useEffect, useRef, useState } from 'react';

// DESIGN.md, Card editor: the row unit scales with the column, 192px at a
// 287px column, and never grows past the board's own 192px.
export const BOARD_ROW = 192;
const BOARD_COLUMN = 287;
const PHONE = '(max-width: 760px)';

/**
 * The board's row unit at the width of the preview's board. On phones the
 * preview is as wide as the phone's own board, so it keeps the board's unit.
 */
export function useRowUnit() {
  const board = useRef<HTMLDivElement>(null);
  const [unit, setUnit] = useState(BOARD_ROW);
  useEffect(() => {
    const element = board.current;
    if (element === null) {
      return undefined;
    }
    const observer = new ResizeObserver(([entry]) => {
      const column = ((entry?.contentRect.width ?? 0) - 3) / 4;
      const phone = window.matchMedia(PHONE).matches;
      setUnit(phone ? BOARD_ROW : Math.round(BOARD_ROW * Math.min(1, column / BOARD_COLUMN)));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { board, unit };
}

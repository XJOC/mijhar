/** Shared by the live board, arrangement, card previews and export. */
export const COLUMNS = 24;
export const QUARTER = COLUMNS / 4;
export const THIRD = COLUMNS / 3;
export const HALF = COLUMNS / 2;
export const WIDTHS: readonly number[] = [QUARTER, THIRD, HALF, 2 * THIRD, 3 * QUARTER, COLUMNS];

export function clampWidth(width: number): number {
  return Math.min(Math.max(Math.trunc(width), 1), COLUMNS);
}

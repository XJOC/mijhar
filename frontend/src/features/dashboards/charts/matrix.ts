import { formatCell, toNumber } from './format';
import { shortFigure } from './hbar';
import type { Pivot } from './pivot';

// Percent of the brand's colour. The faintest cell still shows that it holds a value, and the strongest under the
// highest leaves its figure readable on any brand, in both themes.
const FAINTEST = 5;
const STRONGEST = 38;

export interface MatrixScale {
  /** How much of the brand's colour a cell takes: all of it for the one highest, none for a gap or below zero. */
  tint: (cell: string | null) => number;
  /** The figure as a cell writes it: whole where the table's largest is in the thousands. */
  write: (cell: string) => string;
}

/** How a coloured table reads: each cell's colour and rounding come from all of them together. */
export function matrixScale(cells: Pivot['cells']): MatrixScale {
  let highest = 0;
  let holders = 0;
  let largest = 0;
  for (const cell of cells.flat()) {
    const value = cell === null ? null : toNumber(cell);
    if (value === null) continue;
    largest = Math.max(largest, Math.abs(value));
    if (value > highest) {
      highest = value;
      holders = 1;
    } else if (value === highest) {
      holders += 1;
    }
  }
  return {
    tint(cell) {
      const value = cell === null ? null : toNumber(cell);
      if (value === null || value < 0 || highest === 0) return 0;
      // Equal cells look equal: the full colour is for one that stands alone.
      if (value === highest && holders === 1) return 100;
      return FAINTEST + ((STRONGEST - FAINTEST) * value) / highest;
    },
    write: (cell) => {
      const exact = formatCell(cell);
      return shortFigure(exact, toNumber(cell), largest) ?? exact;
    },
  };
}

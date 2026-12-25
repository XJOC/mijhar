/** The widths, in numbers side by side, at which a board card lays its numbers out anew (the classes in `NumberList`). */
const FITS = [2, 3, 4, 6] as const;

/**
 * How many of a card's numbers stand side by side where `fits` of them have room. A card one row tall is read across,
 * a taller one down, two numbers to each of its rows. What does not fill the lines leaves fewer to each, so four are
 * two pairs and not three and one.
 */
export function across(count: number, rows: number, fits: number): number {
  const most = Math.min(fits, rows > 1 ? Math.ceil(count / (rows * 2)) : count);
  return Math.ceil(count / Math.ceil(count / most));
}

/** The same at each width, as the variables the classes read. */
export function numbersAcross(count: number, rows: number): Record<`--fits-${number}`, number> {
  return Object.fromEntries(FITS.map((fits) => [`--fits-${String(fits)}`, across(count, rows, fits)]));
}

// How far each character of the figures' face moves the line, in em, at its heaviest weight: the digits are all one
// width, so a figure's room is known before it is drawn.
const DIGIT = 0.559;
const SIGNS: Partial<Record<string, number>> = { ',': 0.243, '.': 0.243, '-': 0.303, '%': 0.64, '+': 0.676, '\u2212': 0.676, ' ': 0.26 };

/** The riyal symbol and the space after it, as `Amount` draws them. */
const SYMBOL = 0.79;

/** What follows the point is written at this share of the figure's size. */
export const FRACTION = 0.46;

function advance(text: string): number {
  return [...text].reduce((sum, char) => sum + (SIGNS[char] ?? DIGIT), 0);
}

/** The width of a figure in em of its own size: the whole part, its small fraction and the riyal symbol. */
export function figureEm(whole: string, fraction: string, money: boolean): number {
  return advance(whole) + FRACTION * advance(fraction) + (money ? SYMBOL : 0);
}

// From three digits before the point, what follows it is detail.
const DETAIL = /^(\D?[\d,]*\d{3})(\.\d+)$/;

/** A large figure's fraction apart from it, to be written small; a small figure ("4.7", "12.5%") stays whole. */
export function splitFraction(text: string): [whole: string, fraction: string] {
  const match = DETAIL.exec(text);
  return match === null ? [text, ''] : [match[1] ?? text, match[2] ?? ''];
}

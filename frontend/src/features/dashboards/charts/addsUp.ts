import { ARTICLE, foldText } from '../valueSearch';

// What is said of a column whose rows do not add up. The builder names its sums this way (`avg_total`), and so does
// whoever writes the query.
const LATIN = ['avg', 'average', 'mean', 'median', 'max', 'maximum', 'min', 'minimum', 'rate', 'ratio', 'percent', 'percentage', 'pct', 'distinct', 'unique', 'stddev', 'variance'];
// The same in Arabic, as `foldText` spells them: average, rate, median, share, highest, least, lowest, largest, smallest.
const ARABIC = [
  '\u0645\u062a\u0648\u0633\u0637',
  '\u0645\u0639\u062f\u0644',
  '\u0648\u0633\u064a\u0637',
  '\u0646\u0633\u0628\u0647',
  '\u0627\u0639\u0644\u064a',
  '\u0627\u0642\u0644',
  '\u0627\u062f\u0646\u064a',
  '\u0627\u0643\u0628\u0631',
  '\u0627\u0635\u063a\u0631',
];
const NOT_ADDED = new Set([...LATIN, ...ARABIC]);

/**
 * Whether a column's values make a total, by its name: a card has the result and not the question behind it. Averages,
 * extremes, shares and distinct counts added together are the total of nothing.
 */
export function addsUp(name: string): boolean {
  const { text } = foldText(name.replace(/([a-z\d])([A-Z])/g, '$1 $2'));
  return !text.split(/[^\p{L}\p{N}]+/u).some((word) => NOT_ADDED.has(word) || (word.startsWith(ARTICLE) && NOT_ADDED.has(word.slice(ARTICLE.length))));
}

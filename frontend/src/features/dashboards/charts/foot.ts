import { monthSpans } from './dates';

/** Kept free between a word and the plot's side edge, which on a board is the card's own. */
export const EDGE = 14;
const NAMES_APART = 16;

interface FootLabel {
  name: string;
  /** What it stands under, counted in points from the first: the point itself, or the middle of a month's. */
  at: number;
  /** A month the plot hardly shows, named only where the others leave it room. */
  spare: boolean;
}

/** The names a plot can carry at its foot, from its start to its end. */
export interface Foot {
  labels: readonly FootLabel[];
  /** They are the points' own names, not their months'. */
  points: boolean;
}

/** Days or weeks that run over several months are named by those months; every other plot by its points. */
export function plotFoot(labels: readonly string[], shown: readonly string[]): Foot {
  const months = monthSpans(labels);
  if (months.length > 0) {
    return { labels: months.map(({ name, first, last, partial }) => ({ name, at: (first + last) / 2, spare: partial })), points: false };
  }
  return { labels: shown.map((name, at) => ({ name, at, spare: false })), points: true };
}

/**
 * The indexes of names `step` apart among `count`. With `ends` both ends are among them, and the rest are centred between
 * the two, so what the step leaves over is shared; without, they go back from the last.
 */
function stepped(count: number, step: number, ends: boolean): number[] {
  const last = count - 1;
  if (!ends) {
    return Array.from({ length: Math.floor(last / step) + 1 }, (_, index) => (last % step) + index * step);
  }
  const between = Math.max(0, Math.floor(last / step) - 1);
  const from = Math.round((last - (between - 1) * step) / 2);
  return [0, ...Array.from({ length: between }, (_, index) => from + index * step), last];
}

export interface FootName {
  name: string;
  /** Where its middle stands, in pixels. */
  x: number;
}

/**
 * The names written: the last always, which is the one the figure is of, and the others an equal step apart, the smallest
 * that keeps them clear of each other. A plot whose first point stands on its very edge starts there, so that point is
 * named too. No name leaves the plot.
 */
export function footNames(foot: Foot, xAt: (at: number) => number, measure: (name: string) => number, from: number, to: number): FootName[] {
  const start = from + EDGE;
  const end = to - EDGE;
  const place = ({ name, at }: FootLabel) => {
    const half = measure(name) / 2;
    return { name, half, x: Math.min(Math.max(xAt(at), start + half), end - half), held: xAt(at) - half < start };
  };
  type Name = ReturnType<typeof place>;
  const clear = (before: Name, after: Name) => before.x + before.half + NAMES_APART <= after.x - after.half;
  const names = foot.labels.filter(({ spare }) => !spare).map(place);
  const [first] = names;
  const last = names.at(-1);
  if (first === undefined || last === undefined || last.x - last.half < start) {
    return [];
  }
  const ends = foot.points && first.held && clear(first, last);
  let kept = [last];
  for (let step = 1; step < names.length; step += 1) {
    const tried = stepped(names.length, step, ends).flatMap((index) => names[index] ?? []);
    if (tried.every((one, index) => index === 0 || clear(tried[index - 1] ?? one, one))) {
      kept = tried;
      break;
    }
  }
  const spare = foot.labels.filter((label) => label.spare).map(place);
  const before = spare.filter((one) => clear(one, kept[0] ?? last));
  const after = spare.filter((one) => clear(kept.at(-1) ?? last, one));
  return [...before, ...kept, ...after].map(({ name, x }) => ({ name, x }));
}

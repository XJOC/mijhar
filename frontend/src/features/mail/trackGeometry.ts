/** Which way an alert watches its number: above the limit, or below it. "Rows appear" has no limit and no track. */
export type Direction = 'gt' | 'lt';

/** Strict, as the server compares: the limit itself never holds the condition (PROJECT_PLAN.md, 2.25). */
export function conditionHolds(value: number, limit: number, op: Direction): boolean {
  return op === 'gt' ? value > limit : value < limit;
}

/** Where the parts of a limit track sit, as percentages of its length from the start edge. */
export interface Track {
  valuePct: number;
  limitPct: number;
  /** The accent fill runs from the start to here. */
  fillTo: number;
  /** The amber stretch between the value and the limit, only while the condition holds. */
  stretch: { from: number; to: number } | null;
}

// Room beyond the larger of the two numbers, so the limit's tick never sits on the track's end.
const HEADROOM = 1.2;

function share(amount: number, scale: number): number {
  return Math.min(100, Math.max(0, (amount / scale) * 100));
}

/**
 * The Limit Track Rule (docs/design/alerts.md): the fill is the value, or the limit when the value is past it
 * and the condition is about that excess; the stretch between value and limit is amber while the condition
 * holds, and nothing else on the track is.
 */
export function trackOf(value: number, limit: number, op: Direction): Track {
  const largest = Math.max(Math.abs(value), Math.abs(limit));
  const scale = largest === 0 ? 1 : largest * HEADROOM;
  const valuePct = share(value, scale);
  const limitPct = share(limit, scale);
  if (!conditionHolds(value, limit, op)) {
    return { valuePct, limitPct, fillTo: valuePct, stretch: null };
  }
  return op === 'gt'
    ? { valuePct, limitPct, fillTo: limitPct, stretch: { from: limitPct, to: valuePct } }
    : { valuePct, limitPct, fillTo: valuePct, stretch: { from: valuePct, to: limitPct } };
}

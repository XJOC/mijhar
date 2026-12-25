import type { Better, Cell, QueryResult, VisualConfig } from '../../../api/types';
import { currencyName } from '../../../components/currency';
import { t } from '../../../i18n';
import { fill } from '../drill';
import { formatFigure } from './figure';
import { formatDateLabels } from './dates';
import { formatNumber } from './format';
import { changeTone, type ChangeTone } from './kpi';
import { addValue, decimalText, pivotValue, type Decimal } from './pivotTotals';

interface Change {
  index: number;
  label: Cell;
  value: Decimal;
}

export interface WaterfallStep {
  name: string;
  /** Totals and the folded remainder have no single category to drill into. */
  category: Cell;
  from: number;
  to: number;
  delta: number;
  text: string;
  balance: string;
  tone: ChangeTone | 'total';
}

export interface Waterfall {
  steps: WaterfallStep[];
  start: string;
  end: string;
  money: boolean;
  count: number;
  folded: number;
  rise?: Change;
  fall?: Change;
}

type Computed = { ok: true; waterfall: Waterfall } | { ok: false; problem: 'empty' | 'cut' | 'value' };

const ZERO: Decimal = { units: 0n, scale: 0 };

// Compare magnitudes without rounding neighbouring BIGINTs or tiny decimal changes.
function larger(a: Decimal, b: Decimal): boolean {
  const aa = a.units < 0n ? -a.units : a.units;
  const bb = b.units < 0n ? -b.units : b.units;
  const scale = Math.max(a.scale, b.scale);
  return aa * 10n ** BigInt(scale - a.scale) > bb * 10n ** BigInt(scale - b.scale);
}

function labelOf(label: Cell): string {
  return label === null ? t('value.null') : String(label);
}

function signed(value: Decimal): string {
  return (value.units > 0n ? '+' : '') + formatFigure(decimalText(value));
}

/** Reserve the last slot for Other only once we actually run out of room. */
function collect(result: QueryResult, x: number, y: number, first: boolean, slots: number) {
  const kept: Change[] = [];
  let opening: Change | undefined;
  let rise: Change | undefined;
  let fall: Change | undefined;
  let other: Decimal | null = null;
  for (const [index, row] of result.rows.entries()) {
    const value = pivotValue(row[y]);
    const label = row[x];
    if (value === undefined || label === undefined || !Number.isFinite(Number(decimalText(value)))) {
      return null;
    }
    const step = { index, label, value };
    if (first && index === 0) {
      opening = step;
      continue;
    }
    if (value.units > 0n && (rise === undefined || larger(value, rise.value))) {
      rise = step;
    }
    if (value.units < 0n && (fall === undefined || larger(value, fall.value))) {
      fall = step;
    }
    // Only the largest 22 changes can be drawn, in their original order on ties.
    const at = kept.findIndex((item) => larger(value, item.value));
    kept.splice(at < 0 ? kept.length : at, 0, step);
    while (kept.length > (other === null ? slots : slots - 1)) {
      const removed = kept.pop();
      if (removed !== undefined) {
        other = addValue(other, removed.value);
      }
    }
  }
  kept.sort((a, b) => a.index - b.index);
  return { opening, rise, fall, kept, other };
}

function makeStep(before: Decimal, after: Decimal, item: Change, better: Better, total: boolean): WaterfallStep {
  const delta = Number(decimalText(item.value));
  return {
    name: labelOf(item.label),
    category: total || item.index < 0 ? null : item.label,
    from: Number(decimalText(before)),
    to: Number(decimalText(after)),
    delta,
    text: total ? formatFigure(decimalText(after)) : signed(item.value),
    balance: formatFigure(decimalText(after)),
    tone: total ? 'total' : changeTone(delta, better),
  };
}

/** Keep the exact balance for captions and tooltips. Only plot positions need floating-point coordinates. */
export function computeWaterfall(result: QueryResult, visual: VisualConfig, limit = 24): Computed {
  if (result.truncated) {
    return { ok: false, problem: 'cut' };
  }
  if (result.rows.length === 0) {
    return { ok: false, problem: 'empty' };
  }
  const { x, y: [measure], better = 'up', first_is_total: first = true, end_total: last = true } = visual;
  const unique = (name: string) => result.columns.includes(name) && result.columns.indexOf(name) === result.columns.lastIndexOf(name);
  if (x === null || measure === undefined || visual.y.length !== 1 || x === measure || !unique(x) || !unique(measure)) {
    return { ok: false, problem: 'value' };
  }
  const room = Number.isFinite(limit) ? Math.max(3, Math.floor(limit)) : 24;
  const slots = Math.min(22, room - Number(first) - Number(last));
  const parts = collect(result, result.columns.indexOf(x), result.columns.indexOf(measure), first, slots);
  if (parts === null) {
    return { ok: false, problem: 'value' };
  }
  const { opening, kept, other, rise, fall } = parts;
  let balance = opening?.value ?? ZERO;
  const start = formatFigure(decimalText(balance));
  const steps = opening === undefined ? [] : [makeStep(ZERO, balance, opening, better, true)];
  const count = result.rows.length - Number(first);
  const folded = count - kept.length;
  if (other !== null) {
    kept.push({ index: -1, label: fill(t('waterfall.other'), { count: formatNumber(folded) }), value: other });
  }
  for (const change of kept) {
    const next = addValue(balance, change.value);
    steps.push(makeStep(balance, next, change, better, false));
    balance = next;
  }
  if (last) {
    steps.push(makeStep(ZERO, balance, { index: -1, label: t('waterfall.total'), value: balance }, better, true));
  }
  if (steps.some((step) => !Number.isFinite(step.to) || !Number.isFinite(step.delta))) {
    return { ok: false, problem: 'value' };
  }
  const names = formatDateLabels(steps.map((step) => step.name));
  steps.forEach((step, index) => { step.name = names[index] ?? step.name; });
  const end = formatFigure(decimalText(balance));
  return { ok: true, waterfall: { steps, start, end, count, folded, money: visual.money.includes(measure), rise, fall } };
}

export function waterfallText(title: string, waterfall: Waterfall): string {
  const { start, end, count, rise, fall, money } = waterfall;
  const amount = (value: string) => money ? `${value} ${currencyName()}` : value;
  const summary = [fill(t('waterfall.summary'), { title, count: formatNumber(count), start: amount(start), end: amount(end) })];
  if (rise !== undefined) {
    summary.push(fill(t('waterfall.biggest_rise'), { name: labelOf(rise.label), value: amount(signed(rise.value)) }));
  }
  if (fall !== undefined) {
    summary.push(fill(t('waterfall.biggest_fall'), { name: labelOf(fall.label), value: amount(signed(fall.value)) }));
  }
  return summary.join(' ');
}

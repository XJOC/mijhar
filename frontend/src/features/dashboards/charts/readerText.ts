import type { Cell } from '../../../api/types';
import { plural, t, type MessageKey } from '../../../i18n';
import type { Combo } from './combo';
import { formatCell, formatFixed, formatNumber } from './format';
import type { Funnel } from './funnel';
import type { Gauge } from './gauge';
import type { HBar } from './hbar';
import { changeTone, type ChangeTone } from './kpi';
import type { KpiSeries } from './kpiSeries';
import type { Progress } from './progress';
import type { Better } from '../../../api/types';

type Values = Record<string, string>;

/** A message with its `{name}` slots filled. */
function say(key: MessageKey, values: Values): string {
  return Object.entries(values).reduce((text, [name, value]) => text.replaceAll(`{${name}}`, value), t(key));
}

/** One decimal, no sign: the share of a goal or of the first step. */
export function formatShare(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`;
}

function amount(text: string, money: boolean): string {
  return money ? `${text} ${t('reader.riyal')}` : text;
}

function figure(cell: Cell, money: boolean): string {
  return amount(formatCell(cell), money);
}

function joined(names: readonly string[]): string {
  return names.join(' و');
}

function trend(tone: ChangeTone): string {
  return t(tone === 'good' ? 'reader.trend_good' : 'reader.trend_bad');
}

/**
 * The sentence a screen reader gets for each card drawn on a canvas or SVG
 * (charts.md, "Screen readers"), written from the result so it is never
 * stale. The editor shows the same sentence to the admin.
 */
export function kpiSeriesText(title: string, series: KpiSeries, better: Better): string {
  const { last, previous, change, points } = series;
  const alone = say('reader.kpi_alone', { title, value: figure(last.cell, series.money), period: last.shown });
  const first = points[0];
  if (previous === null || change === null || first === undefined) {
    return alone;
  }
  const span = {
    count: plural('chart.periods', points.length, formatNumber(points.length)),
    first: first.shown,
    last: last.shown,
  };
  const common = { title, value: figure(last.cell, series.money), period: last.shown, previous: previous.shown, previousValue: formatCell(previous.cell), ...span };
  if (change === 0) {
    return say('reader.kpi_flat', common);
  }
  return say('reader.kpi_series', {
    ...common,
    direction: t(change > 0 ? 'kpi.up' : 'kpi.down'),
    percent: formatShare(Math.abs(change)),
    trend: trend(changeTone(change, better)),
  });
}

export function progressText(title: string, progress: Progress): string {
  const values = {
    title,
    value: figure(progress.value, progress.money),
    goal: amount(formatCell(progress.goalCell), progress.money),
    percent: progress.ratio === null ? '' : formatShare(progress.ratio),
  };
  if (progress.ratio === null) {
    return say('reader.progress_null', values);
  }
  return say(progress.over ? 'reader.progress_over' : 'reader.progress', values);
}

export function gaugeText(title: string, gauge: Gauge): string {
  const range = { title, value: figure(gauge.value, gauge.money), min: formatNumber(gauge.min), max: formatNumber(gauge.max) };
  const band = gauge.band === null ? undefined : gauge.bands[gauge.band];
  if (band === undefined) {
    return say('reader.gauge_null', range);
  }
  const sentence = say('reader.gauge', { ...range, band: t(band.name), from: formatNumber(band.from), to: formatNumber(band.to) });
  if (gauge.beyond === null) {
    return sentence;
  }
  return `${sentence} ${t(gauge.beyond === 'above' ? 'reader.gauge_above' : 'reader.gauge_below')}`;
}

/** The index of the largest and of the smallest value, ignoring NULLs; null when there is none. */
function extremes(values: readonly (number | null)[]): { high: number; low: number } | null {
  const known = values.flatMap((value, index) => (value === null ? [] : [{ value, index }]));
  const [firstKnown] = known;
  if (firstKnown === undefined) {
    return null;
  }
  const high = known.reduce((best, one) => (one.value > best.value ? one : best), firstKnown);
  const low = known.reduce((best, one) => (one.value < best.value ? one : best), firstKnown);
  return { high: high.index, low: low.index };
}

function labelled(label: string | undefined, value: number | null | undefined, money: boolean, decimals: number | null): string {
  return `${label ?? ''} ${amount(value === null || value === undefined ? t('value.null') : formatFixed(value, decimals), money)}`;
}

export function hbarText(title: string, hbar: HBar): string {
  const { data } = hbar;
  const first = data.series[0];
  const categories = plural('chart.categories', data.labels.length, formatNumber(data.labels.length));
  const counts =
    data.series.length < 2
      ? categories
      : say('reader.hbar_series', {
          categories,
          series: plural('chart.series_count', data.series.length, formatNumber(data.series.length)),
          names: joined(data.series.map((series) => series.name)),
        });
  const head = say('reader.hbar', { title, counts });
  const ends = extremes(first?.values ?? []);
  if (first === undefined || ends === null) {
    return head;
  }
  const at = (index: number) => labelled(data.labels[index], first.values[index], first.money, first.decimals);
  return `${head} ${say('reader.hbar_range', { high: at(ends.high), low: at(ends.low) })}`;
}

export function comboText(combo: Combo): string {
  const { data, kinds } = combo;
  const named = (kind: 'bar' | 'line') => data.series.filter((_, index) => kinds[index] === kind).map((series) => series.name);
  const firstLabel = data.shown[0] ?? '';
  const lastLabel = data.shown[data.shown.length - 1] ?? '';
  const sentence = say('reader.combo', {
    bars: joined(named('bar')),
    lines: joined(named('line')),
    axis: combo.secondAxis ? t('reader.combo_second_axis') : '',
    span: plural('chart.periods', data.labels.length, formatNumber(data.labels.length)),
    first: firstLabel,
    last: lastLabel,
  });
  const bars = data.series[kinds.indexOf('bar')];
  const ends = extremes(bars?.values ?? []);
  if (bars === undefined || ends === null) {
    return sentence;
  }
  const value = formatFixed(bars.values[ends.high] ?? 0, bars.decimals);
  return `${sentence} ${say('reader.combo_top', { name: bars.name, value: amount(value, bars.money), at: data.shown[ends.high] ?? '' })}`;
}

export function funnelText(funnel: Funnel): string {
  const { steps } = funnel;
  const first = steps[0];
  const last = steps[steps.length - 1];
  const count = plural('chart.steps', steps.length, formatNumber(steps.length));
  if (first === undefined || last === undefined || steps.length < 2) {
    return say('reader.funnel_one', { steps: count, first: first?.name ?? '', firstValue: figure(first?.cell ?? null, funnel.money) });
  }
  const sentence = say('reader.funnel', {
    steps: count,
    first: first.name,
    firstValue: figure(first.cell, funnel.money),
    last: last.name,
    lastValue: figure(last.cell, funnel.money),
    share: formatShare(last.share),
  });
  const before = funnel.worst === null ? undefined : steps[funnel.worst - 1];
  return before === undefined ? sentence : `${sentence} ${say('reader.funnel_drop', { before: before.name })}`;
}

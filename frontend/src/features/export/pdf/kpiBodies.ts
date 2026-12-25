import type { Better, Cell, QueryResult, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { formatFigure } from '../../dashboards/charts/figure';
import { figureEm, splitFraction } from '../../dashboards/charts/figureWidth';
import { formatCell, formatChange, formatFixed, isNumericCell } from '../../dashboards/charts/format';
import { changeTone, computeKpi, isAmount, severalNumbers, widestFigure, type ChangeTone, type NamedNumber } from '../../dashboards/charts/kpi';
import { computeKpiSeries, type KpiSeries } from '../../dashboards/charts/kpiSeries';
import { across } from '../../dashboards/charts/numbersAcross';
import { kpiLineMode } from '../../dashboards/charts/trend';
import { problemBody, type Box, type Paint } from './bodies';
import { bigFigure, figure } from './figures';
import { div, isolate, smart, span, txt, type Html } from './html';
import type { PdfColors } from './palette';
import { trendBody, type TrendPlace } from './trendBody';

/** Where a number card stands: its body's box, its height in board rows, and the padding a trend runs past. */
export interface FigureRoom extends Box {
  rows: number;
  bleed: { x: number; bottom: number };
  /** On the brand's field. */
  lead: boolean;
  /** The width of a period's name, to name only the points that have room. */
  measure: (text: string) => number;
}

// The tallest a figure grows in a card of one, two or three rows, at the print's row height.
const FIGURE_MAX = [58, 58, 130, 170];
const FIGURE_MIN = 28;
const COMPARE_MIN = 12.5;

/** The figure's size: by the card's height and width, smaller when its characters would pass the width. */
export function figureSize(text: string, amount: boolean, width: number, rows: number): number {
  const [whole, fraction] = splitFraction(text);
  const wanted = Math.min(Math.max(width * 0.2, FIGURE_MIN), FIGURE_MAX[Math.min(rows, 3)] ?? FIGURE_MIN);
  return Math.min(wanted, width / figureEm(whole, fraction, amount));
}

/** The sentence grows with a tall card's figure and its width, so beside a huge number it is not a footnote. */
function compareSize(room: FigureRoom): number {
  return Math.max(COMPARE_MIN, Math.min(room.width * 0.022, (FIGURE_MAX[Math.min(room.rows, 3)] ?? FIGURE_MIN) * 0.115));
}

const TONE: Record<ChangeTone, 'up' | 'down' | 'muted'> = { good: 'up', bad: 'down', flat: 'muted' };

interface Comparison {
  change: number;
  better: Better;
  previous: Cell;
  money: boolean;
  period?: string;
  size: number;
}

/** "أعلى بـ5.9% من 4,276,253.20 في نوفمبر": the words say which way it moved, their colour whether that is good news. */
function compare({ change, better, previous, money, period, size }: Comparison, colors: PdfColors): Html {
  const [before = '', after = ''] = t(change < 0 ? 'kpi.lower' : 'kpi.higher').split('{change}');
  const moved =
    change === 0
      ? span('', txt(t('kpi.unchanged')))
      : // The message's own space beside the number ("5.9% higher") must survive between flex items.
        span(`display:flex;white-space:pre;font-weight:600;color:${colors[TONE[changeTone(change, better)]]}`, [span('', txt(before)), isolate(txt(formatChange(change))), span('', txt(after))]);
  return div(`display:flex;flex-wrap:wrap;align-items:center;column-gap:4px;font-size:${size.toFixed(1)}px;color:${colors.muted}`, [
    moved,
    // "من" and its amount move to the next line together, as on screen.
    div('display:flex;align-items:center;gap:4px', [
      change === 0 ? null : span('', txt(t('kpi.than'))),
      figure(formatFigure(previous), money && isNumericCell(previous), colors.muted, size, 500),
    ]),
    period === undefined ? null : span('', txt(`${t('kpi.in')} ${period}`)),
  ]);
}

function block(number: Html, line: Html | null): Html {
  return div('display:flex;flex-direction:column;gap:6px', [number, line]);
}

// The least room of one number beside others, the space between two and between two lines, and a name's line, as on screen.
const NUMBER_ROOM = 136;
const NUMBER_GAP = 24;
const LINE_GAP = 6;
const NAME_LINE = 20;

/** Several numbers of one row, each under its name and all in one size. Paper does not scroll, so many make them smaller. */
function numbersBody(numbers: readonly NamedNumber[], money: readonly string[], room: FigureRoom, colors: PdfColors): Html {
  const beside = across(numbers.length, room.rows, Math.max(1, Math.floor((room.width + NUMBER_GAP) / (NUMBER_ROOM + NUMBER_GAP))));
  const lines = Math.ceil(numbers.length / beside);
  const width = (room.width - NUMBER_GAP * (beside - 1)) / beside;
  const height = (room.height - LINE_GAP * (lines - 1)) / lines;
  const size = Math.min(width * 0.2, FIGURE_MAX[Math.min(room.rows, 3)] ?? FIGURE_MIN, (height - NAME_LINE) * 0.9, width / widestFigure(numbers, money));
  return div(`display:flex;flex-wrap:wrap;gap:${String(LINE_GAP)}px ${String(NUMBER_GAP)}px`, numbers.map(({ column, name, cell }) =>
    div(`display:flex;flex-direction:column;width:${width.toFixed(1)}px;height:${height.toFixed(1)}px;overflow:hidden`, [
      div(`display:flex;height:${String(NAME_LINE)}px;overflow:hidden;white-space:nowrap;font-size:12.5px;color:${colors.muted}`, smart(name)),
      bigFigure(formatFigure(cell), money.includes(column) && isNumericCell(cell), cell === null ? colors.muted : colors.ink, size),
    ]),
  ));
}

export function kpiBody(result: QueryResult, visual: VisualConfig, room: FigureRoom, paint: Paint): Html {
  const numbers = severalNumbers(result, visual);
  if (numbers !== null) return numbersBody(numbers, visual.money, room, paint.colors);
  const computed = computeKpi(result, visual.y);
  if (!computed.ok) {
    return problemBody(computed.problem, paint);
  }
  const { value, previous, change } = computed.kpi;
  const money = isAmount(result.columns, visual);
  const amount = money && isNumericCell(value);
  const { colors } = paint;
  const text = formatFigure(value);
  const size = figureSize(text, amount, room.width, room.rows);
  const line = change === null ? null : compare({ change, better: visual.better ?? 'up', previous, money, size: compareSize(room) }, colors);
  return block(bigFigure(text, amount, value === null ? colors.muted : colors.ink, size), line);
}

/** The last period's figure and its change, with the whole series as a body where the card has room for it. */
export function kpiSeriesBody(result: QueryResult, visual: VisualConfig, room: FigureRoom, paint: Paint): Html {
  const computed = computeKpiSeries(result, visual);
  if (!computed.ok) {
    return problemBody(computed.problem, paint);
  }
  const { series } = computed;
  const { last, previous, change, money, decimals } = series;
  const { colors } = paint;
  const text = last.value === null ? formatCell(last.cell) : formatFixed(last.value, decimals);
  const amount = money && last.value !== null;
  const mode = series.points.length < 2 ? 'none' : kpiLineMode(room);
  const side = mode === 'side';
  const size = figureSize(text, amount, side ? room.width * 0.45 : room.width, room.rows);
  const line = previous === null || change === null ? null : compare({ change, better: visual.better ?? 'up', previous: previous.cell, money, period: previous.shown, size: compareSize(room) }, colors);
  const number = block(bigFigure(text, amount, colors.ink, size), line);
  if (mode === 'none') return number;
  // The figure's line, and the sentence's with the gap before it.
  const taken = size * 1.08 + (line === null ? 0 : compareSize(room) * 1.7 + 6);
  return withTrend(series, number, { side, size, taken }, room, colors);
}

/** The trend runs to the card's edges and foot, beside the figure in a wide short card and under it otherwise. */
function withTrend(series: KpiSeries, number: Html, at: { side: boolean; size: number; taken: number }, room: FigureRoom, colors: PdfColors): Html {
  const full = room.height + room.bleed.bottom;
  // Room for the longer of the figure and its sentence.
  const column = Math.max(184, at.size * 4.5);
  const place: TrendPlace = at.side
    ? { width: room.width + room.bleed.x - column - 20, height: full, lead: room.lead }
    : // A pixel past each edge, which the card clips, so rounding leaves no sliver of field beside the body.
      { width: room.width + room.bleed.x * 2 + 2, height: full - at.taken - (room.rows >= 2 ? 20 : 8), lead: room.lead };
  const trend = place.height < 8 ? null : trendBody(series, place, room.measure, colors);
  if (at.side) {
    return div(`display:flex;gap:20px;height:${String(full)}px;margin-inline-end:-${String(room.bleed.x)}px;margin-bottom:-${String(room.bleed.bottom)}px`, [
      div(`display:flex;flex-direction:column;width:${String(column)}px;flex-shrink:0`, number),
      div('display:flex;align-items:flex-end', trend === null ? [] : [trend]),
    ]);
  }
  return div(`display:flex;flex-direction:column;justify-content:space-between;height:${String(full)}px;margin-bottom:-${String(room.bleed.bottom)}px`, [
    number,
    trend === null ? null : div(`display:flex;margin:0 -${String(room.bleed.x + 1)}px`, trend),
  ]);
}

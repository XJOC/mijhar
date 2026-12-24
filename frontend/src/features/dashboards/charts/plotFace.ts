import type { ChartTheme } from './chartConfig';
import type { ChartData, PlotType } from './chartData';
import { formatMark } from './format';
import { leadingRow } from './hbar';

/**
 * How a plot says what it shows (DESIGN.md, Plots that write their own values). One series writes its names and values
 * on its marks: `flat` columns carry the value above and the name inside their foot, `upright` ones carry both inside,
 * reading up, and a `body` is a line or an area that stands on zero with its periods named at its foot. The `-under`
 * faces write the names below marks too short to hold them. `axes` is every other plot: several series, negative
 * values, or no room for words.
 */
export type PlotFace = 'flat' | 'flat-under' | 'upright' | 'body' | 'body-under' | 'axes';

/** The width of a word on the plot, in pixels; values are written `strong`. */
export type WordWidth = (text: string, strong: boolean) => number;

export function wordFont(theme: Pick<ChartTheme, 'font' | 'fontSize'>, strong: boolean): string {
  return `${strong ? '700' : '500'} ${String(theme.fontSize)}px ${theme.font}`;
}

let pen: CanvasRenderingContext2D | null = null;

export function wordWidth(theme: ChartTheme): WordWidth {
  pen ??= document.createElement('canvas').getContext('2d');
  return (text, strong) => {
    if (pen === null) {
      return Number.POSITIVE_INFINITY;
    }
    pen.font = wordFont(theme, strong);
    return pen.measureText(text).width;
  };
}

/** What a plot of one series writes, and which mark leads. */
export interface PlotWords {
  names: readonly string[];
  /** Null where the cell has no value. */
  values: readonly (string | null)[];
  money: boolean;
  leading: number;
}

/** The words of a plot with one series; null when several share it. */
export function plotWords(data: ChartData, lit: number | null): PlotWords | null {
  const [series, second] = data.series;
  if (series === undefined || second !== undefined) {
    return null;
  }
  const largest = Math.max(0, ...series.values.map((value) => Math.abs(value ?? 0)));
  return {
    names: data.shown,
    values: series.values.map((value) => (value === null ? null : formatMark(value, largest))),
    money: series.money,
    leading: leadingRow(series.values, lit),
  };
}

/** Kept free between a name and the foot it stands on, and between the two words of an upright column. */
export const WORD_GAP = 10;
/** The line of values above flat columns, and the line of names below short marks. */
export const WORD_LINE = 26;

// The riyal symbol and its space before a figure.
const SYMBOL_ROOM = 14;
// A column takes this much of its slot, up to a width past which it reads as a block.
export const COLUMN_SHARE = 0.84;
export const THICKEST_COLUMN = 112;
// An upright word needs its own line height across the column.
const UPRIGHT_FROM = 18;
// A line or an area keeps its axes in a plot smaller than this.
const BODY_FROM = { width: 220, height: 96 };

interface PlotRoom {
  width: number;
  height: number;
}

function columnFace(words: PlotWords, lowest: number, room: PlotRoom, width: WordWidth): PlotFace {
  const column = Math.min(THICKEST_COLUMN, (room.width / words.names.length) * COLUMN_SHARE);
  if (column < UPRIGHT_FROM) {
    return 'axes';
  }
  const name = Math.max(...words.names.map((text) => width(text, false)));
  const value = Math.max(...words.values.map((text) => width(text ?? '', true)));
  if (Math.max(name, value + (words.money ? SYMBOL_ROOM : 0)) + WORD_GAP <= column) {
    return (room.height - WORD_LINE) * lowest >= WORD_LINE + WORD_GAP ? 'flat' : 'flat-under';
  }
  return name + value + 3 * WORD_GAP <= room.height ? 'upright' : 'axes';
}

/**
 * The face for the data in the pixels it has. A line stands on zero only when its values reach down to half of the
 * highest: past that the shape would flatten, so it keeps its own range and the axis that says so.
 */
export function plotFace(data: ChartData, type: PlotType, room: PlotRoom | null, width: WordWidth): PlotFace {
  const words = type === 'pie' ? null : plotWords(data, null);
  const known = (data.series[0]?.values ?? []).filter((value) => value !== null);
  const highest = Math.max(0, ...known);
  const lowest = known.length === 0 ? 0 : Math.min(...known) / highest;
  if (words === null || room === null || highest === 0 || lowest < 0) {
    return 'axes';
  }
  if (type === 'bar') {
    return columnFace(words, lowest, room, width);
  }
  if (known.length < 2 || room.width < BODY_FROM.width || room.height < BODY_FROM.height || (type === 'line' && lowest > 0.5)) {
    return 'axes';
  }
  return (room.height - WORD_LINE) * lowest >= WORD_LINE + WORD_GAP ? 'body' : 'body-under';
}

/** Whether the unit still has to be written beside the plot: on its axis, or for upright columns, where no value carries the riyal symbol. */
export function needsUnit(data: ChartData, type: PlotType, face: PlotFace): boolean {
  const money = data.series.length > 0 && data.series.every((series) => series.money);
  const carried = data.series.length === 1 && (type !== 'bar' || face === 'flat' || face === 'flat-under');
  return money && !carried;
}

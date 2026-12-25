import type { Cell, QueryResult, TableColumn, VisualConfig } from '../../../api/types';
import { displayedCell, tableColumns } from '../../../components/tableColumns';
import { t } from '../../../i18n';
import { formatCell, formatDateTime, formatFixed, formatPercent, formatShare, isDateTimeCell, isNumericCell } from '../../dashboards/charts/format';
import { changeTone, computeKpi, type ChangeTone } from '../../dashboards/charts/kpi';
import { computeKpiSeries } from '../../dashboards/charts/kpiSeries';
import { computeFunnel } from '../../dashboards/charts/funnel';
import { computeGauge } from '../../dashboards/charts/gauge';
import { barFigure, computeHBar } from '../../dashboards/charts/hbar';
import { problemMessage, type ChartProblem } from '../../dashboards/charts/problem';
import { computeProgress } from '../../dashboards/charts/progress';
import { FONT_MONO } from './fonts';
import { div, isolate, raw, smart, span, txt, type Html } from './html';
import type { PdfColors } from './palette';
import { riyalMark } from './riyal';

/** The room a card body has, in pixels. */
export interface Box {
  width: number;
  height: number;
}

export interface Paint {
  colors: PdfColors;
}

const MONO = `font-family:'${FONT_MONO}'`;

/** A sentence in the card's body: a failure's cause or a setting the admin must fix. */
export function sentence(text: string, color: string, tail: Html | null = null): Html {
  return div(`display:flex;flex:1;align-items:center;font-size:13px;line-height:1.5;color:${color}`, [span('', txt(text)), tail]);
}

export function problemBody(problem: ChartProblem, paint: Paint): Html {
  if (problem.kind === 'empty') {
    return sentence(t('result.empty'), paint.colors.muted);
  }
  const tail = problem.kind === 'missing_column' ? span(`${MONO};font-size:12px;margin-inline-start:6px`, isolate(txt(problem.column))) : null;
  return sentence(t(problemMessage(problem)), paint.colors.ink2, tail);
}

/** A figure; an amount carries the riyal symbol on its left, in any direction (SAMA rule 2). */
function figure(text: string, amount: boolean, color: string, size: number): Html {
  const style = `${MONO};font-size:${String(size)}px;font-weight:500;color:${color}`;
  if (!amount) {
    return isolate(txt(text), style);
  }
  return div(`display:flex;direction:ltr;align-items:center;gap:${String(Math.round(size * 0.25))}px;${style}`, [riyalMark(color, size), span('', txt(text))]);
}

function triangle(up: boolean, color: string): Html {
  const path = up ? 'M4 1 7.5 7h-7z' : 'M4 7 .5 1h7z';
  return raw(`<svg viewBox="0 0 8 8" fill="${color}" style="width:8px;height:8px"><path d="${path}"/></svg>`);
}

function toneColor(tone: ChangeTone, colors: PdfColors): string {
  return tone === 'good' ? colors.up : tone === 'bad' ? colors.down : colors.muted;
}

/** The change as a triangle and a signed percentage, coloured by whether it is good news. */
function change(ratio: number, better: VisualConfig['better'], colors: PdfColors): Html {
  const color = toneColor(changeTone(ratio, better ?? 'up'), colors);
  return span(`display:flex;align-items:center;gap:3px;${MONO};font-size:12px;font-weight:500;color:${color}`, [
    ratio === 0 ? null : triangle(ratio > 0, color),
    isolate(txt(formatPercent(ratio))),
  ]);
}

function versus(previous: Html, colors: PdfColors): Html {
  return div(`display:flex;align-items:center;gap:4px;font-size:12px;color:${colors.muted};white-space:nowrap`, [span('', txt(t('kpi.versus'))), previous]);
}

function kpiLayout(figureHtml: Html, line: Html | null): Html {
  return div('display:flex;flex-direction:column;gap:6px', [figureHtml, line]);
}

export function kpiBody(result: QueryResult, visual: VisualConfig, paint: Paint): Html {
  const computed = computeKpi(result);
  if (!computed.ok) {
    return problemBody(computed.problem, paint);
  }
  const { value, previous, change: ratio } = computed.kpi;
  const amount = result.columns.some((column) => visual.money.includes(column)) && isNumericCell(value);
  const { colors } = paint;
  const line =
    ratio === null
      ? null
      : div('display:flex;flex-wrap:wrap;align-items:center;column-gap:10px;row-gap:2px', [
          change(ratio, visual.better, colors),
          versus(figure(formatCell(previous), amount, colors.muted, 12), colors),
        ]);
  return kpiLayout(figure(formatCell(value), amount, value === null ? colors.muted : colors.ink, 34), line);
}

export function kpiSeriesBody(result: QueryResult, visual: VisualConfig, paint: Paint): Html {
  const computed = computeKpiSeries(result, visual);
  if (!computed.ok) {
    return problemBody(computed.problem, paint);
  }
  const { last, previous, change: ratio, money, decimals } = computed.series;
  const { colors } = paint;
  const text = last.value === null ? formatCell(last.cell) : formatFixed(last.value, decimals);
  const prior = previous === null ? null : span(`font-size:12px;color:${colors.muted}`, txt(`${t('kpi.versus')} ${previous.shown}`));
  const line = div('display:flex;align-items:center;gap:10px', [ratio === null ? null : change(ratio, visual.better, colors), prior]);
  return kpiLayout(figure(text, money && last.value !== null, colors.ink, 34), line);
}

/** One bar on a track: `share` is 0 to 1 of the track's width. */
function bar(share: number, color: string, track: string, height: number): Html {
  const width = `${(Math.min(Math.max(share, 0), 1) * 100).toFixed(2)}%`;
  return div(`display:flex;width:100%;height:${String(height)}px;background:${track};border-radius:2px`, div(`width:${width};height:${String(height)}px;background:${color};border-radius:2px`));
}

function rowLine(label: string, track: Html, value: Html, colors: PdfColors, labelWidth: number): Html {
  return div('display:flex;align-items:center;gap:10px;height:22px', [
    div(`display:flex;width:${String(labelWidth)}px;font-size:12px;color:${colors.ink2};overflow:hidden;white-space:nowrap`, smart(label)),
    div('display:flex;flex:1', track),
    div(`display:flex;${MONO};font-size:12px;color:${colors.ink}`, value),
  ]);
}

function moreLine(count: number, colors: PdfColors): Html | null {
  return count > 0 ? div(`font-size:11px;color:${colors.muted}`, txt(t('pdf.and_more').replace('{count}', String(count)))) : null;
}

/** Bars with the label and the exact value per row: a bar list, a horizontal bar chart, or a short bar chart. */
export function barsBody(result: QueryResult, visual: VisualConfig, box: Box, paint: Paint): Html {
  const computed = computeHBar(result, visual);
  if (!computed.ok) {
    return problemBody(computed.problem, paint);
  }
  const { data, largest, comparison } = computed.hbar;
  const { colors } = paint;
  const fit = Math.max(Math.floor((box.height - 14) / 22), 1);
  const shown = Math.min(data.labels.length, fit);
  const labelWidth = Math.min(Math.max(box.width * 0.3, 70), 160);
  const rows = data.shown.slice(0, shown).map((label, index) => {
    const series = data.series[0];
    const value = series?.values[index] ?? null;
    const compared = comparison.findIndex((isPrevious, at) => isPrevious && at !== 0);
    const second = compared === -1 ? null : (data.series[compared]?.values[index] ?? null);
    const track = div('display:flex;flex-direction:column;gap:2px;width:100%', [
      bar(largest === 0 ? 0 : (value ?? 0) / largest, colors.accent, colors.panel2, second === null ? 12 : 8),
      second === null ? null : bar(largest === 0 ? 0 : second / largest, colors.prev, colors.panel2, 4),
    ]);
    const text = barFigure(result, data, index) ?? formatCell(null);
    return rowLine(label, track, isolate(txt(text)), colors, labelWidth);
  });
  return div('display:flex;flex-direction:column', [...rows, moreLine(data.labels.length - shown, colors)]);
}

export function funnelBody(result: QueryResult, visual: VisualConfig, box: Box, paint: Paint): Html {
  const computed = computeFunnel(result, visual);
  if (!computed.ok) {
    return problemBody(computed.problem, paint);
  }
  const { colors } = paint;
  const fit = Math.max(Math.floor((box.height - 14) / 24), 1);
  const steps = computed.funnel.steps.slice(0, fit);
  const rows = steps.map((step) => {
    const text = formatCell(step.cell);
    const rate = step.conversion === null ? '' : ` · ${formatShare(step.conversion)}`;
    return div('display:flex;align-items:center;gap:10px;height:24px', [
      div(`display:flex;width:110px;font-size:12px;color:${colors.ink2};overflow:hidden;white-space:nowrap`, smart(step.name)),
      div('display:flex;flex:1', bar(step.share, colors.accent, colors.panel2, 14)),
      div(`display:flex;${MONO};font-size:12px;color:${colors.ink}`, isolate(txt(`${text}${rate}`))),
    ]);
  });
  return div('display:flex;flex-direction:column', [...rows, moreLine(computed.funnel.steps.length - steps.length, colors)]);
}

export function progressBody(result: QueryResult, visual: VisualConfig, paint: Paint): Html {
  const computed = computeProgress(result, visual);
  if (!computed.ok) {
    return problemBody(computed.problem, paint);
  }
  const { progress } = computed;
  const { colors } = paint;
  const toneFill = progress.tone === 'bad' ? colors.down : progress.tone === 'good' ? colors.up : colors.accent;
  const detail = [
    txt(`${t('progress.of')} `),
    isolate(txt(formatCell(progress.goalCell))),
    progress.ratio === null ? null : txt(' · '),
    progress.ratio === null ? null : isolate(txt(formatShare(progress.ratio))),
  ];
  return kpiLayout(
    figure(formatCell(progress.value), progress.money && progress.valueNumber !== null, colors.ink, 34),
    div('display:flex;flex-direction:column;gap:8px', [
      bar(progress.fill, toneFill, colors.panel2, 10),
      span(`font-size:12px;color:${colors.muted}`, detail),
    ]),
  );
}

export function gaugeBody(result: QueryResult, visual: VisualConfig, paint: Paint): Html {
  const computed = computeGauge(result, visual);
  if (!computed.ok) {
    return problemBody(computed.problem, paint);
  }
  const { gauge } = computed;
  const { colors } = paint;
  const tones = { bad: colors.down, warn: colors.warn, good: colors.up };
  const band = gauge.band === null ? null : gauge.bands[gauge.band];
  const name = band === null ? null : span(`font-size:13px;font-weight:600;color:${tones[band.tone]}`, txt(t(band.name)));
  const scale = [isolate(txt(formatCell(gauge.min))), txt(' – '), isolate(txt(formatCell(gauge.max)))];
  return kpiLayout(
    figure(formatCell(gauge.value), gauge.money && gauge.valueNumber !== null, colors.ink, 34),
    div('display:flex;flex-direction:column;gap:8px', [
      name,
      bar(gauge.fraction, band === null ? colors.accent : tones[band.tone], colors.panel2, 10),
      span(`font-size:12px;color:${colors.muted}`, scale),
    ]),
  );
}

/** What a table cell shows: numbers grouped, date-times as MySQL prints them, NULL marked. */
function cellText(cell: Cell): string {
  return isDateTimeCell(cell) && typeof cell === 'string' ? formatDateTime(cell) : formatCell(cell);
}

/** `words` is what the card writes in the cell's place: a column's title, or the name the card gives a value. */
function tableCell(cell: Cell, words: string | undefined, colors: PdfColors, head: boolean): Html {
  const numeric = words === undefined && isNumericCell(cell);
  const text = words ?? cellText(cell);
  const font = numeric ? `${MONO};font-size:11px;justify-content:flex-end` : 'font-size:11.5px';
  return div(`display:flex;flex:1;min-width:0;padding:0 8px;overflow:hidden;white-space:nowrap;${font};${head ? 'font-weight:600;' : ''}color:${head ? colors.ink2 : colors.ink}`, numeric ? isolate(txt(text)) : smart(text));
}

function tableRow(cells: readonly Html[], colors: PdfColors, head: boolean): Html {
  const border = `border-bottom:1px solid ${colors.seam}`;
  return div(`display:flex;align-items:center;height:${String(TABLE_ROW)}px;${border};${head ? `background:${colors.panel2}` : ''}`, cells);
}

/** The table's row height in pixels, shared with the pagination that counts how many fit. */
export const TABLE_ROW = 26;

/** Header row, then the given rows, in the columns the card shows on screen: a hidden one stays off the paper too. */
export function tableBody(columns: string[], rows: readonly Cell[][], colors: PdfColors, settings?: readonly TableColumn[]): Html {
  const shown = tableColumns(columns, settings);
  const head = shown.map(({ name, pref }) => tableCell(name, pref?.label ?? name, colors, true));
  const line = (row: readonly Cell[]) =>
    shown.map(({ index, pref }) => {
      const cell = row[index] ?? null;
      return tableCell(cell, displayedCell(pref, cell), colors, false);
    });
  return div('display:flex;flex-direction:column;width:100%', [tableRow(head, colors, true), ...rows.map((row) => tableRow(line(row), colors, false))]);
}

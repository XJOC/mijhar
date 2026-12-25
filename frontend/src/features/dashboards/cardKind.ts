import type { ChartType, QueryResult, TextCardType, VisualConfig, Widget } from '../../api/types';
import { drawsBarList } from './charts/barLayout';
import { severalNumbers } from './charts/kpi';

/** A card that runs a query and draws its result. */
export type QueryWidget = Widget & { chart_type: ChartType };

/** A text or heading card: its text came with the dashboard, and it never runs. */
export type TextWidget = Widget & { chart_type: TextCardType };

export function isTextCard<W extends Pick<Widget, 'chart_type'>>(widget: W): widget is W & { chart_type: TextCardType } {
  return widget.chart_type === 'text' || widget.chart_type === 'heading';
}

export function isQueryCard(widget: Widget): widget is QueryWidget {
  return !isTextCard(widget);
}

export type Card<W extends Pick<Widget, 'chart_type'> = Widget> =
  | { kind: 'query'; widget: W & { chart_type: ChartType } }
  | { kind: 'text'; widget: W & { chart_type: TextCardType } };

/** The widget as the kind of card it is, so a screen draws each kind from its own type. The public page's cards are one too. */
export function cardOf<W extends Pick<Widget, 'chart_type'>>(widget: W): Card<W> {
  const type = widget.chart_type;
  if (type === 'text' || type === 'heading') {
    return { kind: 'text', widget: { ...widget, chart_type: type } };
  }
  return { kind: 'query', widget: { ...widget, chart_type: type } };
}

/**
 * The database of a card that runs a query: the server requires one on every
 * such card. Were it missing, the server refuses the 0 with 422 instead of
 * saving a card that reads nowhere.
 */
export function databaseOf(widget: Pick<Widget, 'project_id'>): number {
  return widget.project_id ?? 0;
}

/** A board's first card that runs, in the board's order: null on a board with none. */
export function firstCard(widgets: readonly Pick<Widget, 'id' | 'chart_type'>[]): number | null {
  return widgets.find((widget) => !isTextCard(widget))?.id ?? null;
}

/**
 * The number that leads a board: its first card that runs, when that card is a figure. It alone stands on the
 * brand's colour, so the eye has one place to start, and whoever arranges the board chooses it by putting it first.
 */
export function leadCard(widgets: readonly Pick<Widget, 'id' | 'chart_type'>[]): number | null {
  const first = firstCard(widgets);
  return widgets.find((widget) => widget.id === first)?.chart_type === 'kpi' ? first : null;
}

/** The figure cards: a number leads and the cell is small, so they share the KPI's phone width and short states. */
export function isKpiLike(type: Widget['chart_type']): type is 'kpi' | 'progress' | 'gauge' {
  return type === 'kpi' || type === 'progress' || type === 'gauge';
}

/** One figure and its comparison, with nothing drawn under it: no table behind it is worth a switch. */
export function isLoneFigure({ chart_type: type, visual_config: visual }: { chart_type: ChartType; visual_config: VisualConfig }): boolean {
  return isKpiLike(type) && visual.kpi_mode !== 'series';
}

/**
 * How many numbers a card shows together, each under its name; 0 for one number and for every other drawing. Before
 * the answer is in, the settings say it.
 */
export function numbersShown({ chart_type: type, visual_config: visual }: { chart_type: ChartType; visual_config: VisualConfig }, result: QueryResult | undefined): number {
  if (type !== 'kpi' || visual.kpi_mode === 'series') {
    return 0;
  }
  const count = result === undefined ? visual.y.length : (severalNumbers(result, visual)?.length ?? 0);
  return count > 1 ? count : 0;
}

/** Cards whose title steps back, because the figure or the bars under it lead. */
export function isCompactCard(type: ChartType, visual: VisualConfig, result: QueryResult | undefined): boolean {
  return isKpiLike(type) || type === 'hbar' || drawsBarList(type, visual, result);
}

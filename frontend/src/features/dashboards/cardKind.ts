import type { ChartType, QueryResult, TextCardType, VisualConfig, Widget } from '../../api/types';
import { drawsBarList } from './charts/barLayout';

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

/** The figure cards: a number leads and the cell is small, so they share the KPI's phone width and short states. */
export function isKpiLike(type: Widget['chart_type']): type is 'kpi' | 'progress' | 'gauge' {
  return type === 'kpi' || type === 'progress' || type === 'gauge';
}

/**
 * Cards whose header is compact: the figure or the bars lead, the time moves
 * to the foot and the tools show on hover.
 */
export function isCompactCard(type: ChartType, visual: VisualConfig, result: QueryResult | undefined): boolean {
  return isKpiLike(type) || type === 'hbar' || drawsBarList(type, visual, result);
}

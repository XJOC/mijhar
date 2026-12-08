import type { ChartType, QueryResult, TextCardType, VisualConfig, Widget } from '../../api/types';
import { drawsBarList } from './charts/barLayout';

/** A card that runs a query and draws its result. */
export type QueryWidget = Widget & { chart_type: ChartType };

/** A text or heading card: its text came with the dashboard, and it never runs. */
export type TextWidget = Widget & { chart_type: TextCardType };

export function isTextCard(widget: Widget): widget is TextWidget {
  return widget.chart_type === 'text' || widget.chart_type === 'heading';
}

export function isQueryCard(widget: Widget): widget is QueryWidget {
  return !isTextCard(widget);
}

export type Card = { kind: 'query'; widget: QueryWidget } | { kind: 'text'; widget: TextWidget };

/** The widget as the kind of card it is, so a screen draws each kind from its own type. */
export function cardOf(widget: Widget): Card {
  const type = widget.chart_type;
  if (type === 'text' || type === 'heading') {
    return { kind: 'text', widget: { ...widget, chart_type: type } };
  }
  return { kind: 'query', widget: { ...widget, chart_type: type } };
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

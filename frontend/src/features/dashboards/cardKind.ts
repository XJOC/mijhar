import type { ChartType, TextCardType, Widget } from '../../api/types';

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

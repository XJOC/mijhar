/*
 * A size changed outside arrange mode, in the card editor or the card list. On an arranged tab the cards it then
 * covers move by arrange mode's rule, and that arrangement is stored before the card itself is.
 */
import type { Arrangement, Widget } from '../../../api/types';
import { orderWidgets } from '../grid';
import { arrangementOf, putArrangement } from './arrangement';
import { boxesOf, isArranged, settle } from './placement';

/**
 * The arrangement to store first, or null when saving the card alone will do: an unarranged tab, the same size,
 * or a stored heading, which the server keeps at one size. `widgets` are the dashboard's.
 */
export function resizedArrangement(widgets: readonly Widget[], widgetId: number, size: { width: number; height: number }): Arrangement | null {
  const widget = widgets.find((item) => item.id === widgetId);
  if (widget === undefined || widget.chart_type === 'heading' || (widget.width === size.width && widget.height === size.height)) {
    return null;
  }
  const tabCards = orderWidgets(widgets.filter((item) => item.tab_id === widget.tab_id));
  return isArranged(tabCards) ? arrangementOf(widget.tab_id, settle(boxesOf(tabCards), widgetId, size)) : null;
}

/** Stores the arrangement a new size needs, if any. Run before the request that saves the card. */
export async function settleSize(dashboardId: number, widgets: readonly Widget[], widgetId: number, size: { width: number; height: number }): Promise<void> {
  const body = resizedArrangement(widgets, widgetId, size);
  if (body !== null) {
    await putArrangement(dashboardId, body);
  }
}

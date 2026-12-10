/*
 * A size changed outside arrange mode, in the card editor or the card list. On an arranged tab the cards it then
 * covers move by arrange mode's rule, and that arrangement is stored before the card itself is.
 */
import type { Arrangement, Widget } from '../../../api/types';
import { isArranged, orderWidgets } from '../grid';
import { peekDashboard } from '../useDashboard';
import { arrangementOf, putArrangement } from './arrangement';
import { boxesOf, settle } from './placement';

type Size = { width: number; height: number };

/** The card, when this is a new size for it that the arrangement may have to make room for. */
function resized(widgets: readonly Widget[], widgetId: number, size: Size): Widget | null {
  const widget = widgets.find((item) => item.id === widgetId);
  const same = widget === undefined || (widget.width === size.width && widget.height === size.height);
  // The server keeps a stored heading at one size.
  return same || widget.chart_type === 'heading' ? null : widget;
}

/**
 * The arrangement to store first, or null when saving the card alone will do: an unarranged tab, the same size,
 * or a stored heading. `widgets` are the dashboard's.
 */
export function resizedArrangement(widgets: readonly Widget[], widgetId: number, size: Size): Arrangement | null {
  const widget = resized(widgets, widgetId, size);
  if (widget === null) {
    return null;
  }
  const tabCards = orderWidgets(widgets.filter((item) => item.tab_id === widget.tab_id));
  return isArranged(tabCards) ? arrangementOf(widget.tab_id, settle(boxesOf(tabCards), widgetId, size)) : null;
}

/**
 * Stores the arrangement a new size needs, if any. Run before the request that saves the card. The places are
 * read fresh: the page may be old, and writing its places back would undo an arrangement saved since.
 */
export async function settleSize(dashboardId: number, widgets: readonly Widget[], widgetId: number, size: Size): Promise<void> {
  if (resized(widgets, widgetId, size) === null) {
    return;
  }
  const now = await peekDashboard(dashboardId);
  const body = resizedArrangement(now.widgets, widgetId, size);
  if (body !== null) {
    await putArrangement(dashboardId, body);
  }
}

import type { CardAlerts, FilterValues, Widget } from '../../api/types';
import type { DisplayState } from '../mail/alertState';

function withFilters(params: URLSearchParams, filters: FilterValues): URLSearchParams {
  const held = Object.fromEntries(Object.entries(filters).filter(([, values]) => values.length > 0));
  if (Object.keys(held).length > 0) {
    params.set('filters', JSON.stringify(held));
  }
  return params;
}

/** The alerts list, with one alert selected. */
export function alertPath(id: number): string {
  return `/settings/alerts/${String(id)}`;
}

/**
 * The editor for a new alert on a card, with the dashboard's applied filters in the link. A filter with no
 * value is left out, so a card with none applied has a link with none.
 */
export function newAlertPath(widget: Pick<Widget, 'id' | 'dashboard_id'>, filters: FilterValues): string {
  const params = new URLSearchParams({ card: String(widget.id), dashboard: String(widget.dashboard_id) });
  return `/settings/alerts/new?${withFilters(params, filters).toString()}`;
}

/** The editor for a new scheduled report of a dashboard, with the filters in view; `newAlertParams` reads it back. */
export function newReportPath(dashboardId: number, filters: FilterValues): string {
  const params = new URLSearchParams({ dashboard: String(dashboardId) });
  return `/settings/reports/new?${withFilters(params, filters).toString()}`;
}

function positiveId(raw: string | null): number | null {
  const id = Number(raw);
  return raw !== null && Number.isSafeInteger(id) && id > 0 ? id : null;
}

function readFilters(raw: string | null): FilterValues {
  if (raw === null) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    const values: FilterValues = {};
    for (const [name, list] of Object.entries(parsed)) {
      if (!Array.isArray(list) || !list.every((item): item is string => typeof item === 'string')) {
        return {};
      }
      values[name] = list;
    }
    return values;
  } catch {
    // A link edited by hand is not worth a failure: the editor opens with no filters copied in.
    return {};
  }
}

/** What `newAlertPath` wrote, read back; each part that does not hold up reads as absent. */
export function newAlertParams(params: URLSearchParams): { card: number | null; dashboard: number | null; filters: FilterValues } {
  return { card: positiveId(params.get('card')), dashboard: positiveId(params.get('dashboard')), filters: readFilters(params.get('filters')) };
}

/** The mark on a card's bell: failed is loudest, then met; a card whose alerts are all quiet shows the quiet mark. */
export function bellState(summary: CardAlerts): DisplayState | null {
  if (summary.count === 0) {
    return null;
  }
  return summary.failed > 0 ? 'failed' : summary.met > 0 ? 'met' : 'ok';
}

import type { ReportBody } from '../../../api/reports';
import type { DashboardView, FilterValues, ReportSchedule, Widget } from '../../../api/types';
import type { MessageKey } from '../../../i18n';
import { isQueryCard, type QueryWidget } from '../../dashboards/cardKind';
import { orderWidgets } from '../../dashboards/grid';
import { findPeriod } from '../../dashboards/period';
import { mailRestriction } from '../alerts/cardIndex';
import { excludingSendDay } from './reportPeriod';

/** What the editor's fields hold. A `name` of null follows the dashboard's title until the admin writes one. */
export interface ReportDraft {
  dashboardId: number | null;
  name: string | null;
  cadence: ReportSchedule['cadence'];
  weekdays: number[];
  monthDay: number;
  hour: number;
  filters: FilterValues;
  /** Cards left out, so a card added to the dashboard later is in. */
  hidden: number[];
  recipients: number[];
  paused: boolean;
}

const DEFAULT_HOUR = 8;
const PLAIN_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Weekly on Sunday at eight, to the admin who makes it. */
export function blankDraft(meId: number, dashboardId: number | null = null): ReportDraft {
  return { dashboardId, name: null, cadence: 'weekly', weekdays: [0], monthDay: 1, hour: DEFAULT_HOUR, filters: {}, hidden: [], recipients: [meId], paused: false };
}

export function draftFromReport(report: ReportSchedule): ReportDraft {
  return {
    dashboardId: report.dashboard_id,
    name: report.name,
    cadence: report.cadence,
    weekdays: report.weekdays,
    monthDay: report.month_day ?? 1,
    hour: report.hour,
    filters: report.filters,
    hidden: report.hidden_widgets,
    // Those who stopped it stay in the list, and the server keeps that they did.
    recipients: report.recipients.map((person) => person.user_id),
    paused: report.paused,
  };
}

/** The cards a report can carry, tab by tab and then in grid order, as the server reads them. */
export function queryCards(view: DashboardView): QueryWidget[] {
  const tabOf = (widget: Widget) => view.tabs.findIndex((tab) => tab.id === widget.tab_id);
  return orderWidgets(view.widgets.filter(isQueryCard)).sort((a, b) => tabOf(a) - tabOf(b));
}

export function includedCards(view: DashboardView, hidden: readonly number[]): QueryWidget[] {
  return queryCards(view).filter((card) => !hidden.includes(card.id));
}

/** The days a cadence starts with when it is chosen: weekly takes exactly one. */
export function daysFor(cadence: ReportDraft['cadence'], current: readonly number[]): number[] {
  return cadence === 'weekly' ? [current[0] ?? 0] : [...current];
}

/** Only values the dashboard still has a filter for: the server refuses any other name. */
function heldFilters(view: DashboardView, filters: FilterValues): FilterValues {
  return Object.fromEntries(
    view.filters.flatMap((filter) => {
      const values = (filters[filter.name] ?? []).filter((value) => value !== '');
      return values.length === 0 ? [] : [[filter.name, values] as const];
    }),
  );
}

/** The name as the field shows it. */
export function nameOf(draft: ReportDraft, view: DashboardView | undefined): string {
  return draft.name ?? view?.title ?? '';
}

export function bodyOf(draft: ReportDraft, view: DashboardView): ReportBody {
  const monthly = draft.cadence === 'monthly';
  const present = new Set(view.widgets.map((widget) => widget.id));
  return {
    dashboard_id: view.id,
    name: nameOf(draft, view).trim() || view.title,
    cadence: draft.cadence,
    weekdays: monthly ? [] : daysFor(draft.cadence, draft.weekdays),
    month_day: monthly ? draft.monthDay : null,
    hour: draft.hour,
    filters: heldFilters(view, draft.filters),
    // A card deleted from the dashboard since is dropped: the server refuses an id it does not know.
    hidden_widgets: draft.hidden.filter((id) => present.has(id)),
    recipients: draft.recipients,
    paused: draft.paused,
  };
}

/**
 * The saved report with one change, for pause, resume, removing a recipient from the list and drawing its
 * message. Its filters go as they are saved: leaving out one the dashboard lost is for the admin to choose, in
 * the editor. The server refuses such a report unless the change leaves it paused.
 */
export function bodyFromReport(report: ReportSchedule, view: DashboardView, change: Partial<ReportBody>): ReportBody {
  return { ...bodyOf(draftFromReport(report), view), filters: report.filters, ...change };
}

/** Two plain dates with the first after the last: the report would be empty every time. */
export function periodReversed(view: DashboardView, filters: FilterValues): boolean {
  const pair = findPeriod(view.filters);
  const [from, to] = pair === null ? ['', ''] : [filters[pair.from.name]?.[0] ?? '', filters[pair.to.name]?.[0] ?? ''];
  return PLAIN_DATE.test(from) && PLAIN_DATE.test(to) && from > to;
}

function hasDays(draft: ReportDraft): boolean {
  return draft.cadence === 'monthly' || draft.weekdays.length > 0;
}

/** What keeps the dashboard out of the mail, or null. Only a multi-level pivot can be left out to let the rest through. */
function blockedBy(view: DashboardView, hidden: readonly number[]): MessageKey | null {
  const restriction = mailRestriction(view);
  if (restriction === 'private') return 'editorLock.reportPrivate';
  if (restriction === 'linked') return 'editorLock.reportLinked';
  const pivot = includedCards(view, hidden).some((card) => card.visual_config.pivot_levels !== undefined);
  return pivot ? 'editorLock.reportPivot' : null;
}

/** Why saving is off, or null. A dashboard that takes no report says so before asking for a name or a day. */
export function saveProblem(draft: ReportDraft, view: DashboardView | undefined): MessageKey | null {
  if (view === undefined) {
    return 'report.problem_dashboard';
  }
  const blocked = blockedBy(view, draft.hidden);
  if (blocked !== null) {
    return blocked;
  }
  if (nameOf(draft, view).trim() === '') {
    return 'report.problem_name';
  }
  if (periodReversed(view, draft.filters)) {
    return 'period.reversed';
  }
  if (!hasDays(draft)) {
    return 'report.problem_days';
  }
  if (includedCards(view, draft.hidden).length === 0) {
    return 'report.problem_cards';
  }
  return draft.recipients.length === 0 ? 'report.problem_recipients' : null;
}

/**
 * Why there is no message to draw, or null. A preview runs the cards, so it needs some, and a day to word the
 * message's last line. A dashboard that takes no report waits for neither, and the line beside Save says why.
 */
export function previewProblem(draft: ReportDraft, view: DashboardView | undefined): MessageKey | null {
  if (view === undefined) return 'report.preview_choose';
  if (blockedBy(view, draft.hidden) !== null) return 'report.preview_blocked';
  return includedCards(view, draft.hidden).length > 0 && hasDays(draft) ? null : 'report.preview_idle';
}

/** The board's filters as a new report takes them: its own filters only, and a rolling period without the send day. */
export function copiedFilters(view: DashboardView, filters: FilterValues): FilterValues {
  const held = heldFilters(view, filters);
  const pair = findPeriod(view.filters);
  const from = pair === null ? undefined : held[pair.from.name]?.[0];
  const to = pair === null ? undefined : held[pair.to.name]?.[0];
  if (pair === null || from === undefined || to === undefined) {
    return held;
  }
  const [start, end] = excludingSendDay(from, to);
  return { ...held, [pair.from.name]: [start], [pair.to.name]: [end] };
}

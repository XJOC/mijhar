import type { DashboardView, FilterValues, ReportSchedule } from '../../../api/types';
import { plural, t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { findPeriod } from '../../dashboards/period';
import { hourLabel } from '../../mail/alertTime';
import { filterWords, type Part } from '../alerts/alertSentence';
import { periodDates, periodWords } from './reportPeriod';
import { reportSentence } from './reportSentence';
import { shortCadence, type Timing } from './schedule';

/** Those who receive a report now: a person who stopped it is listed and not counted. */
export function receiving(report: Pick<ReportSchedule, 'recipients'>): number {
  return report.recipients.filter((recipient) => !recipient.left).length;
}

export function peopleWords(count: number): string {
  return plural('alert.people', count, String(count));
}

/** "8:00 ص، إلى 6 أشخاص". */
export function hourAndPeople(hour: number, people: number): string {
  return fill(t('report.hour_people'), { hour: hourLabel(hour), people: peopleWords(people) });
}

/** "أسبوعياً، الأحد، 8:00 ص، إلى 6 أشخاص": a whole report in one muted line. */
export function summaryLine(report: ReportSchedule): string {
  return [shortCadence(report), hourAndPeople(report.hour, receiving(report))].join(t('alert.s.comma'));
}

function pairValues(view: DashboardView, filters: FilterValues): [string, string] | null {
  const pair = findPeriod(view.filters);
  return pair === null ? null : [filters[pair.from.name]?.[0] ?? '', filters[pair.to.name]?.[0] ?? ''];
}

/**
 * The period in words: the dashboard's pair of dates when it has one, else its date filters that hold a value.
 * Null for a dashboard where there is nothing to say about dates.
 */
export function sentencePeriod(view: DashboardView | undefined, filters: FilterValues): string | null {
  if (view === undefined) {
    return null;
  }
  const pair = pairValues(view, filters);
  if (pair !== null) {
    return periodWords(pair[0], pair[1]);
  }
  const dates = filterWords(view.filters.filter((filter) => filter.kind === 'date'), filters);
  return dates.length === 0 ? null : dates.map((date) => `${date.label} ${date.value}`).join(t('alert.s.comma'));
}

/** The values that are not the period, for the tags under a report's name. */
export function filterTags(view: DashboardView, filters: FilterValues): { label: string; value: string }[] {
  const pair = findPeriod(view.filters);
  return filterWords(view.filters.filter((filter) => filter.kind !== 'date' && filter.name !== pair?.from.name), filters);
}

/** The dates a send of `sendDay` covers, or empty when the dashboard has no closed period. */
export function coveredDates(view: DashboardView | undefined, filters: FilterValues, sendDay: Date): string {
  const pair = view === undefined ? null : pairValues(view, filters);
  return pair === null ? '' : periodDates(pair[0], pair[1], sendDay);
}

export interface SentenceOfInput extends Timing {
  filters: FilterValues;
  people: number;
  paused: boolean;
}

export function sentenceOf(report: SentenceOfInput, view: DashboardView | undefined): Part[] {
  const { cadence, weekdays, month_day, hour, people, paused } = report;
  return reportSentence({ cadence, weekdays, month_day, hour, people, paused, period: sentencePeriod(view, report.filters) });
}

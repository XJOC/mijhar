import type { ReportLastRun, ReportSchedule } from '../../../api/types';
import type { MessageKey } from '../../../i18n';
import { parseServerTime } from '../../mail/alertTime';

/** What a screen says about a run: the server's statuses, a run that never finished, and no run yet. */
export type Delivery = 'sent' | 'partial' | 'failed' | 'missed' | 'sending' | 'unfinished' | 'new';

// The server's own bound (routes/admin/schedules): an older `sending` run was lost with the process, and a
// new send may start.
const UNFINISHED_AFTER_MS = 3_600_000;

type RunState = Pick<ReportLastRun, 'status' | 'started_at' | 'error_code'>;

export function deliveryOf(run: RunState | null, now: Date): Delivery {
  if (run === null) {
    return 'new';
  }
  if (run.status === 'sending' && now.getTime() - parseServerTime(run.started_at).getTime() > UNFINISHED_AFTER_MS) {
    return 'unfinished';
  }
  // The server calls a send with a refused address `sent`; one person did not get it.
  return run.status === 'sent' && run.error_code === 'smtp_recipient_rejected' ? 'partial' : run.status;
}

/** Whether a send is running now, so the screen keeps asking for it. */
export function runInFlight(run: RunState | null, now: Date): boolean {
  return deliveryOf(run, now) === 'sending';
}

/** The word beside the dot: a result is never told by colour alone (The Delivery Record Rule). */
export const DELIVERY_WORD: Record<Delivery, MessageKey> = {
  sent: 'report.delivery.sent',
  partial: 'report.delivery.partial',
  failed: 'report.delivery.failed',
  missed: 'report.delivery.missed',
  sending: 'report.delivery.sending',
  unfinished: 'report.delivery.unfinished',
  new: 'report.delivery.new',
};

const ATTENTION: ReadonlySet<Delivery> = new Set(['partial', 'failed', 'missed', 'unfinished']);

export function needsAttention(report: Pick<ReportSchedule, 'last_run'>, now: Date): boolean {
  return ATTENTION.has(deliveryOf(report.last_run, now));
}

/** By next send, paused last; names break ties. */
export function sortReports(reports: readonly ReportSchedule[]): ReportSchedule[] {
  const key = (report: ReportSchedule) => `${report.paused ? '1' : '0'}${report.next_run_at ?? '9'}`;
  return [...reports].sort((a, b) => key(a).localeCompare(key(b)) || a.name.localeCompare(b.name));
}

export type ListFilter = 'all' | 'attention' | 'paused';

export function filterReports(reports: readonly ReportSchedule[], filter: ListFilter, now: Date): ReportSchedule[] {
  if (filter === 'all') {
    return [...reports];
  }
  return reports.filter((report) => (filter === 'paused' ? report.paused : needsAttention(report, now)));
}

export function attentionCount(reports: readonly ReportSchedule[], now: Date): number {
  return filterReports(reports, 'attention', now).length;
}

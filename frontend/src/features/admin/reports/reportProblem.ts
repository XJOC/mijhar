import { codeMessage } from '../../../api/errors';
import type { DashboardView, ReportDetail, ReportRun } from '../../../api/types';
import { plural, t, type MessageKey } from '../../../i18n';
import type { QueryWidget } from '../../dashboards/cardKind';
import { fill } from '../../dashboards/drill';
import { queryCards } from './reportDraft';
import { DELIVERY_WORD, deliveryOf } from './reportStatus';

/** What the problem block says: the result, the causes in plain words, what to do, and the ways to do it. */
export interface Problem {
  tone: 'failed' | 'partial';
  heading: MessageKey;
  causes: string[];
  fix: MessageKey | null;
  resend: boolean;
  /** The words of the link to the editor, where this is put right; null when the editor does not help. */
  edit: MessageKey | null;
  /** The project whose connection can be tried. */
  testProjectId: number | null;
  openCard: QueryWidget | null;
  /** The run whose message can be seen as it arrived. */
  arrivedRun: number | null;
  /** Recipients whose address was refused. */
  remove: { id: number; name: string }[];
}

const NONE = { fix: null, resend: false, edit: null, testProjectId: null, openCard: null, arrivedRun: null, remove: [] };

const DATABASE_CODES: ReadonlySet<string> = new Set(['source_unavailable', 'query_timeout']);

function titleOf(cards: readonly QueryWidget[], id: number): string {
  return cards.find((card) => card.id === id)?.title ?? t('alert.card_unknown');
}

function allCardsFailed(run: ReportRun, cards: readonly QueryWidget[]): Problem {
  const database = run.failed_widgets.find((failed) => DATABASE_CODES.has(failed.code));
  const reasons = [...new Set(run.failed_widgets.map((failed) => codeMessage(failed.code)))];
  return {
    ...NONE,
    tone: 'failed',
    heading: DELIVERY_WORD.failed,
    causes: [codeMessage(run.error_code), ...reasons],
    fix: database === undefined ? 'report.fix.cards' : 'report.fix.database',
    resend: true,
    testProjectId: cards.find((card) => card.id === database?.widget_id)?.project_id ?? null,
  };
}

function failedRun(run: ReportRun, cards: readonly QueryWidget[]): Problem {
  const base = { ...NONE, tone: 'failed' as const, heading: DELIVERY_WORD.failed };
  if (run.error_code === 'report_all_cards_failed') {
    return allCardsFailed(run, cards);
  }
  if (run.error_code === 'recipient_forbidden') {
    return { ...base, causes: [t('report.problem.forbidden')], fix: 'report.fix.recipients', edit: 'report.change_recipients' };
  }
  // Its cause already says what to do, and another send would fail the same way.
  if (run.error_code === 'saved_filter_missing') {
    return { ...base, causes: [codeMessage(run.error_code)], edit: 'action.edit' };
  }
  const mail = run.error_code?.startsWith('smtp_') === true;
  return { ...base, causes: [codeMessage(run.error_code)], fix: mail ? 'report.fix.mail' : null, resend: true };
}

function refused(report: ReportDetail, run: ReportRun): { id: number; name: string }[] {
  return run.rejected_user_ids.flatMap((id) => {
    const person = report.recipients.find((recipient) => recipient.user_id === id);
    return person === undefined || person.left ? [] : [{ id, name: person.name }];
  });
}

function partialRun(report: ReportDetail, run: ReportRun, cards: readonly QueryWidget[]): Problem | null {
  const remove = refused(report, run);
  const failed = run.failed_widgets.map((widget) => fill(t('report.problem.card'), { card: titleOf(cards, widget.widget_id), cause: codeMessage(widget.code) }));
  const names = remove.map((person) => person.name).join(t('alert.s.comma'));
  const causes = [...failed, ...(remove.length === 0 ? [] : [fill(t('report.problem.refused'), { names })])];
  // A refused person who has since been removed leaves nothing to say.
  if (causes.length === 0) {
    return null;
  }
  return {
    ...NONE,
    tone: 'partial',
    heading: DELIVERY_WORD.partial,
    causes,
    openCard: cards.find((card) => card.id === run.failed_widgets[0]?.widget_id) ?? null,
    arrivedRun: failed.length === 0 ? null : run.id,
    remove,
  };
}

/** The problem of the newest run, or null: it leaves once a later send fully arrives. */
export function problemOf(report: ReportDetail, view: DashboardView | undefined, now: Date): Problem | null {
  const run = report.runs[0];
  if (run === undefined) {
    return null;
  }
  const cards = view === undefined ? [] : queryCards(view);
  switch (deliveryOf(run, now)) {
    case 'failed':
      return failedRun(run, cards);
    case 'partial':
      return partialRun(report, run, cards);
    case 'missed':
      return { ...NONE, tone: 'failed', heading: DELIVERY_WORD.missed, causes: [t('report.problem.missed')], resend: true };
    case 'unfinished':
      return { ...NONE, tone: 'partial', heading: DELIVERY_WORD.unfinished, causes: [t('report.problem.unfinished')], resend: true };
    default:
      return null;
  }
}

function reached(run: ReportRun, view: DashboardView | undefined): string {
  if (run.status === 'sending') {
    return t('report.run.sending');
  }
  if (run.status === 'missed') {
    return t('report.problem.missed');
  }
  if (run.status === 'failed') {
    return codeMessage(run.error_code);
  }
  if (run.recipient_count === 0) {
    return t('report.run.nobody');
  }
  const cards = view === undefined ? [] : queryCards(view);
  const failed = run.failed_widgets.map((widget) => fill(t('report.run.card_failed'), { card: titleOf(cards, widget.widget_id) }));
  const arrived = fill(t('report.run.reached'), { sent: String(run.sent_count), total: String(run.recipient_count) });
  const rejected = run.rejected_user_ids.length;
  return [
    ...failed,
    failed.length === 0 ? arrived : fill(t('report.run.and'), { text: arrived }),
    ...(rejected === 0 ? [] : [plural('alert.ev.rejected', rejected, String(rejected))]),
  ].join(t('alert.s.comma'));
}

const TRIGGER_WORD: Record<ReportRun['trigger'], MessageKey | null> = { schedule: null, manual: 'alert.manual', retry: 'report.run.retry' };

/** One line of the record: "وصل إلى 6 من 6", "فشلت «الإيرادات»، ووصل إلى 3 من 3، يدوياً". */
export function runLine(run: ReportRun, view: DashboardView | undefined): string {
  const trigger = TRIGGER_WORD[run.trigger];
  return [reached(run, view), ...(trigger === null ? [] : [t(trigger)])].join(t('alert.s.comma'));
}

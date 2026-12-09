// What the mail, alert and scheduled report routes send and take.
import type { FilterValues } from './types';

/** GET /admin/mail: without `SMTP_URL` only `configured` is there, and alerts cannot be created or checked. */
export type MailStatus = { configured: false } | { configured: true; from: string; utc_offset: string };

export type AlertState = 'new' | 'ok' | 'met' | 'failed';
export type AlertPick = 'last' | 'sum' | 'max' | 'min';
/** `{}` for a card that is a number (kpi, progress, gauge); a column and a rule for every other card. */
export type AlertValue = Record<string, never> | { column: string; pick: AlertPick };
export interface AlertRecipient { user_id: number; name: string; email: string; left: boolean }

/** An alert as GET /admin/alerts gives it. Times are UTC, `YYYY-MM-DD HH:MM:SS`; `limit` is decimal text, null for `rows`. */
export interface Alert {
  id: number; widget_id: number; name: string; value: AlertValue;
  /** Read only, no request body takes these three: the card's title now, the dashboard that holds it, and the label of each filter set in `filters`, by filter name. */
  card_title: string; dashboard_id: number; filter_labels: Record<string, string>;
  op: 'gt' | 'lt' | 'rows'; limit: string | null;
  /** By filter name; a date filter may hold `@day:N` or `@month:N`. */
  filters: FilterValues;
  frequency: 'hourly' | 'daily'; hour: number | null; repeat: 'once' | 'daily';
  recipients: AlertRecipient[]; paused: boolean;
  state: AlertState; state_since: string | null; last_value: string | null;
  last_checked_at: string | null; last_error_code: string | null; next_check_at: string | null;
}

export interface AlertEvent {
  kind: 'fired' | 'reminded' | 'recovered' | 'failed' | 'resumed';
  value: string | null; error_code: string | null; manual: boolean;
  sent_count: number; recipient_count: number; rejected_user_ids: number[]; created_at: string;
}

/** GET /admin/alerts/:id: the alert and its last 20 events, newest first. */
export interface AlertDetail extends Alert { events: AlertEvent[] }

// Scheduled reports. Times are UTC, `YYYY-MM-DD HH:MM:SS`.

/** The last run of a report, as GET /admin/schedules gives it. */
export interface ReportLastRun {
  id: number;
  status: 'sending' | 'sent' | 'partial' | 'failed' | 'missed';
  trigger: 'schedule' | 'manual' | 'retry';
  started_at: string;
  sent_count: number;
  recipient_count: number;
  error_code: string | null;
}

/**
 * A scheduled report. `weekdays` are 0 (Sunday) to 6 (Saturday): one or more for daily, exactly one for weekly, none for
 * monthly, which has `month_day` instead (1 to 28, or -1 for the last day). `filters` is by filter name, and a date filter
 * may hold `@day:N` or `@month:N`. `hidden_widgets` are cards left out: a card added to the dashboard later is in.
 */
export interface ReportSchedule {
  id: number;
  dashboard_id: number;
  name: string;
  cadence: 'daily' | 'weekly' | 'monthly';
  weekdays: number[];
  month_day: number | null;
  hour: number;
  filters: FilterValues;
  hidden_widgets: number[];
  recipients: AlertRecipient[];
  paused: boolean;
  next_run_at: string | null;
  last_run: ReportLastRun | null;
}

/** One run of a report; `resolved_filters` are the dates its relative filters came to at that send. */
export interface ReportRun extends ReportLastRun {
  failed_widgets: { widget_id: number; code: string }[];
  rejected_user_ids: number[];
  resolved_filters: FilterValues;
  finished_at: string | null;
}

/** GET /admin/schedules/:id: the report and its last 20 runs, newest first. */
export type ReportDetail = ReportSchedule & { runs: ReportRun[] };

/** POST /admin/schedules/preview and GET /admin/schedules/:id/runs/:run_id/html: the message as sent. */
export interface ReportPreview {
  subject: string;
  preheader: string;
  html: string;
}

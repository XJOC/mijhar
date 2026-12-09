import { apiGet, apiPost, apiSend } from './client';
import type { FilterValues, ReportDetail, ReportPreview, ReportSchedule } from './types';

/** Every report query starts with this key, so one prefix reaches the list, the details and the messages. */
export const REPORTS_KEY = ['admin', 'schedules'] as const;
/** The list is one request, shared by the settings page and a dashboard's menu. */
export const REPORT_LIST_KEY = [...REPORTS_KEY, 'list'] as const;

export function reportKey(id: number) {
  return [...REPORTS_KEY, 'one', id] as const;
}

/** The body of POST and PUT /admin/schedules and of the preview and test routes: a report without its id and run times. */
export interface ReportBody {
  dashboard_id: number;
  name: string;
  cadence: ReportSchedule['cadence'];
  /** 0 (Sunday) to 6: one or more for daily, one for weekly, none for monthly. */
  weekdays: number[];
  /** Monthly only: 1 to 28, or -1 for the last day. */
  month_day: number | null;
  /** 0 to 23 in the server's offset. */
  hour: number;
  filters: FilterValues;
  hidden_widgets: number[];
  /** User ids. */
  recipients: number[];
  paused: boolean;
}

function path(id: number, rest = ''): string {
  return `/admin/schedules/${String(id)}${rest}`;
}

export function fetchReports(signal?: AbortSignal): Promise<ReportSchedule[]> {
  return apiGet<ReportSchedule[]>('/admin/schedules', signal);
}

export function fetchReport(id: number, signal?: AbortSignal): Promise<ReportDetail> {
  return apiGet<ReportDetail>(path(id), signal);
}

async function expectBody<T>(sent: Promise<T | null>): Promise<T> {
  const body = await sent;
  if (body === null) {
    throw new Error('the server replied without a body');
  }
  return body;
}

export function createReport(body: ReportBody): Promise<ReportSchedule> {
  return expectBody(apiSend<ReportSchedule>('POST', '/admin/schedules', body));
}

export function updateReport(id: number, body: ReportBody): Promise<ReportSchedule> {
  return expectBody(apiSend<ReportSchedule>('PUT', path(id), body));
}

export function deleteReport(id: number): Promise<unknown> {
  return apiSend('DELETE', path(id));
}

/** Starts a send now: it runs on the server after the reply, and the next scheduled time does not move. */
export function sendReport(id: number): Promise<{ run_id: number }> {
  return expectBody(apiSend<{ run_id: number }>('POST', path(id, '/send')));
}

export function previewReport(body: ReportBody, signal?: AbortSignal): Promise<ReportPreview> {
  return apiPost<ReportPreview>('/admin/schedules/preview', body, signal);
}

/** Sends the draft to the admin who asks, and to nobody else. */
export function testReport(body: ReportBody): Promise<unknown> {
  return apiSend('POST', '/admin/schedules/test', body);
}

/** "How it arrived": that run's message with its saved dates and today's numbers. */
export function fetchRunMessage(id: number, runId: number, signal?: AbortSignal): Promise<ReportPreview> {
  return apiGet<ReportPreview>(path(id, `/runs/${String(runId)}/html`), signal);
}

/** What the recipient's confirmation page asks: the report's name, which only a recipient may read. */
export function fetchReportLeaveName(id: number, signal?: AbortSignal): Promise<{ name: string }> {
  return apiGet<{ name: string }>(`/schedules/${String(id)}/leave`, signal);
}

export function leaveReport(id: number): Promise<unknown> {
  return apiSend('POST', `/schedules/${String(id)}/leave`);
}

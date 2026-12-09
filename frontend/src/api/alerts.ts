import { apiGet, apiPost, apiSend } from './client';
import type { Alert, AlertDetail, AlertPick, AlertValue, FilterValues, MailStatus } from './types';

/** Every alert query starts with this key, so one prefix reaches the lists, the details and the bell's menus. */
export const ALERTS_KEY = ['admin', 'alerts'] as const;
export const MAIL_KEY = ['admin', 'mail'] as const;

/** The alerts of one card (the bell's menu), or of every card (the list). */
export function alertsKey(widgetId: number | null) {
  return [...ALERTS_KEY, 'list', widgetId ?? 'all'] as const;
}

export function alertKey(id: number) {
  return [...ALERTS_KEY, 'one', id] as const;
}

/** The body of POST and PUT /admin/alerts and of the preview and test routes: an alert without its id and its state. */
export interface AlertBody {
  widget_id: number;
  name: string;
  value: AlertValue;
  op: Alert['op'];
  /** Decimal text for above and below; null for rows. */
  limit: string | null;
  filters: FilterValues;
  frequency: Alert['frequency'];
  /** Daily only, 0 to 23 in the server's offset. */
  hour: number | null;
  repeat: Alert['repeat'];
  /** User ids. */
  recipients: number[];
  paused: boolean;
}

/** The reply of POST /admin/alerts/preview: the email as it would be written, and the number it was written with. */
export interface AlertPreview {
  subject: string;
  preheader: string;
  html: string;
  /** The digits of the number now, or how many rows there are. */
  value: string;
}

export const PICKS: readonly AlertPick[] = ['last', 'sum', 'max', 'min'];

export function fetchMailStatus(signal?: AbortSignal): Promise<MailStatus> {
  return apiGet<MailStatus>('/admin/mail', signal);
}

export function fetchAlerts(widgetId: number | null, signal?: AbortSignal): Promise<Alert[]> {
  const query = widgetId === null ? '' : `?widget_id=${String(widgetId)}`;
  return apiGet<Alert[]>(`/admin/alerts${query}`, signal);
}

export function fetchAlert(id: number, signal?: AbortSignal): Promise<AlertDetail> {
  return apiGet<AlertDetail>(`/admin/alerts/${String(id)}`, signal);
}

async function expectBody<T>(sent: Promise<T | null>): Promise<T> {
  const body = await sent;
  if (body === null) {
    throw new Error('the server replied without a body');
  }
  return body;
}

export function createAlert(body: AlertBody): Promise<Alert> {
  return expectBody(apiSend<Alert>('POST', '/admin/alerts', body));
}

export function updateAlert(id: number, body: AlertBody): Promise<Alert> {
  return expectBody(apiSend<Alert>('PUT', `/admin/alerts/${String(id)}`, body));
}

export function deleteAlert(id: number): Promise<unknown> {
  return apiSend('DELETE', `/admin/alerts/${String(id)}`);
}

/** A manual check: it answers with the alert after the check, a failed check included. */
export function checkAlert(id: number): Promise<Alert> {
  return expectBody(apiSend<Alert>('POST', `/admin/alerts/${String(id)}/check`));
}

export function previewAlert(body: AlertBody, signal?: AbortSignal): Promise<AlertPreview> {
  return apiPost<AlertPreview>('/admin/alerts/preview', body, signal);
}

/** Sends the draft to the admin who asks, and to nobody else. */
export function testAlert(body: AlertBody): Promise<unknown> {
  return apiSend('POST', '/admin/alerts/test', body);
}

/** What the recipient's confirmation page asks: the alert's name, which only a recipient may read. */
export function fetchLeaveName(id: number, signal?: AbortSignal): Promise<{ name: string }> {
  return apiGet<{ name: string }>(`/alerts/${String(id)}/leave`, signal);
}

export function leaveAlert(id: number): Promise<unknown> {
  return apiSend('POST', `/alerts/${String(id)}/leave`);
}

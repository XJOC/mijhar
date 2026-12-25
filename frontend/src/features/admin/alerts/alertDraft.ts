import type { AlertBody } from '../../../api/alerts';
import type { Alert, AlertPick, ChartType, DashboardFilter, FilterValues, VisualConfig } from '../../../api/types';
import { t, type MessageKey } from '../../../i18n';
import { isKpiLike } from '../../dashboards/cardKind';

/** The card an alert watches, as far as the editor needs to know it. */
export interface CardRef {
  id: number;
  dashboard_id: number;
  project_id: number;
  title: string;
  chart_type: ChartType;
  visual_config: VisualConfig;
}

type Op = Alert['op'];

/** What the editor holds while the admin works: every field as it is typed, before it is a request body. */
export interface AlertDraft {
  name: string;
  /** False until the admin types a name of their own; until then the name is written from the condition. */
  nameTouched: boolean;
  column: string;
  pick: AlertPick;
  op: Op;
  /** As the field shows it, separators and all; `sentLimit` is what it is worth. */
  limit: string;
  filters: FilterValues;
  frequency: Alert['frequency'];
  hour: number;
  repeat: Alert['repeat'];
  recipients: number[];
  paused: boolean;
}

const DEFAULT_HOUR = 8;
const ARABIC_INDIC_ZERO = 0x0660;

/** The conditions a card can have: "rows appear" is for tables, which have rows to appear. */
export function opsFor(type: ChartType): Op[] {
  return type === 'table' ? ['gt', 'lt', 'rows'] : ['gt', 'lt'];
}

/** How a card's rows become one number. A bar's last row is only where the list ends, so bars do not offer it. */
export function picksFor(type: ChartType): AlertPick[] {
  return type === 'bar' || type === 'hbar' || type === 'pie' || type === 'funnel' ? ['sum', 'max', 'min'] : ['last', 'sum', 'max', 'min'];
}

/** A kpi, progress or gauge is one number already; every other card names a column. */
export function isNumberCard(type: ChartType): boolean {
  return isKpiLike(type);
}

/** The columns the card says it draws: its values first, then its axis. A table has none to say. */
export function columnSuggestions(card: CardRef): string[] {
  const names = [...card.visual_config.y, ...(card.visual_config.x === null ? [] : [card.visual_config.x])];
  return [...new Set(names.filter((name) => name !== ''))];
}

/** The limit as the server reads it: Latin digits, "." for the decimal point, no separators or spaces. */
export function normalizeLimit(text: string): string {
  return text
    .replace(/[\u0660-\u0669]/g, (digit) => String((digit.codePointAt(0) ?? ARABIC_INDIC_ZERO) - ARABIC_INDIC_ZERO))
    .replace(/\u066b/g, '.')
    .replace(/[,\u066c\s]/g, '');
}

export function isLimit(text: string): boolean {
  return /^-?\d+(\.\d+)?$/.test(normalizeLimit(text));
}

/** The name an alert gets until the admin writes one: the card, then the condition and its limit. */
export function autoName(cardTitle: string, op: Op, limit: string): string {
  if (op === 'rows') {
    return `${cardTitle}: ${t('alert.name_rows')}`;
  }
  const shown = normalizeLimit(limit);
  return shown === '' ? cardTitle : `${cardTitle} ${op === 'gt' ? t('alert.op_above') : t('alert.op_below')} ${shown}`;
}

/** A new alert on a card: the filters copied in, the admin as the first recipient, checked every hour, once. */
export function emptyDraft(card: CardRef, filters: FilterValues, meId: number): AlertDraft {
  const op: Op = card.chart_type === 'table' ? 'rows' : 'gt';
  return {
    name: autoName(card.title, op, ''),
    nameTouched: false,
    column: isNumberCard(card.chart_type) ? '' : (columnSuggestions(card)[0] ?? ''),
    pick: picksFor(card.chart_type)[0] ?? 'last',
    op,
    limit: '',
    filters,
    frequency: 'hourly',
    hour: DEFAULT_HOUR,
    repeat: 'once',
    recipients: [meId],
    paused: false,
  };
}

export function draftFromAlert(alert: Alert): AlertDraft {
  return {
    name: alert.name,
    nameTouched: true,
    column: 'column' in alert.value ? alert.value.column : '',
    pick: 'pick' in alert.value ? alert.value.pick : 'last',
    op: alert.op,
    limit: groupLimit(alert.limit ?? ''),
    filters: alert.filters,
    frequency: alert.frequency,
    hour: alert.hour ?? DEFAULT_HOUR,
    repeat: alert.repeat,
    recipients: alert.recipients.map((recipient) => recipient.user_id),
    paused: alert.paused,
  };
}

/** The limit a number is held against, as the server reads it; "rows appear" has none. */
export function sentLimit(draft: Pick<AlertDraft, 'op' | 'limit'>): string | null {
  return draft.op === 'rows' ? null : normalizeLimit(draft.limit);
}

/** The request body. A field the card or the condition does not use is left out, which the server requires. */
export function toBody(draft: AlertDraft, card: CardRef): AlertBody {
  return {
    widget_id: card.id,
    name: draft.name.trim(),
    value: isNumberCard(card.chart_type) || draft.op === 'rows' ? {} : { column: draft.column.trim(), pick: draft.pick },
    op: draft.op,
    limit: sentLimit(draft),
    filters: draft.filters,
    frequency: draft.frequency,
    hour: draft.frequency === 'daily' ? draft.hour : null,
    repeat: draft.repeat,
    recipients: draft.recipients,
    paused: draft.paused,
  };
}

/** The first thing that keeps the alert from saving, as the note under the header says it; null when it can. */
export function saveProblem(draft: AlertDraft, card: CardRef): MessageKey | null {
  if (draft.name.trim() === '') {
    return 'alert.problem_name';
  }
  if (!isNumberCard(card.chart_type) && draft.op !== 'rows' && draft.column.trim() === '') {
    return 'alert.problem_column';
  }
  if (draft.op !== 'rows' && !isLimit(draft.limit)) {
    return 'alert.problem_limit';
  }
  return draft.recipients.length === 0 ? 'alert.problem_recipients' : null;
}

/**
 * What the preview depends on. The recipients and the paused flag change nothing in the message, so changing
 * them does not run the card again; everything else, the name included, is in the email.
 */
export function previewKey(body: AlertBody): string {
  return JSON.stringify({ ...body, recipients: [], paused: false });
}

/** The draft after the card it watches changed: the condition, the column and the rule that the new card allows. */
export function retarget(draft: AlertDraft, card: CardRef): AlertDraft {
  const op = opsFor(card.chart_type).includes(draft.op) ? draft.op : (opsFor(card.chart_type)[0] ?? 'gt');
  const picks = picksFor(card.chart_type);
  const columns = columnSuggestions(card);
  const next = {
    ...draft,
    op,
    pick: picks.includes(draft.pick) ? draft.pick : (picks[0] ?? 'last'),
    column: isNumberCard(card.chart_type) ? '' : columns.includes(draft.column) ? draft.column : (columns[0] ?? draft.column),
  };
  return draft.nameTouched ? next : { ...next, name: autoName(card.title, op, draft.limit) };
}

/** A saved alert as a request body, with some fields changed: pausing, resuming, or dropping a recipient who is rejected. */
export function bodyFromAlert(alert: Alert, change: Partial<Pick<AlertBody, 'paused' | 'recipients'>>): AlertBody {
  return {
    widget_id: alert.widget_id,
    name: alert.name,
    value: alert.value,
    op: alert.op,
    limit: alert.limit,
    filters: alert.filters,
    frequency: alert.frequency,
    hour: alert.hour,
    repeat: alert.repeat,
    recipients: alert.recipients.map((recipient) => recipient.user_id),
    paused: alert.paused,
    ...change,
  };
}

/** The limit with its thousands separators, as the field shows it once it loses focus: "1250000.5" reads "1,250,000.5". */
export function groupLimit(text: string): string {
  const clean = normalizeLimit(text);
  const match = /^(-?)(\d+)(\.\d+)?$/.exec(clean);
  if (match === null) {
    return text;
  }
  return `${match[1] ?? ''}${(match[2] ?? '').replace(/\B(?=(\d{3})+$)/g, ',')}${match[3] ?? ''}`;
}

/**
 * "تحت" with "اليوم": today's number starts at zero and only grows, so a "below" condition holds every morning.
 * The editor warns, and saving stays possible (docs/design/alerts.md, Editor).
 */
export function underWithToday(op: Op, filters: FilterValues): boolean {
  return op === 'lt' && Object.values(filters).some((values) => values.includes('@day:0'));
}

/**
 * The filter values for every filter the dashboard has, and for none it does not have: a name the dashboard lacks
 * is refused by the server, and a filter with no value is sent as an empty list, as the board sends it.
 */
export function fillFilters(defs: readonly DashboardFilter[], values: FilterValues): FilterValues {
  return Object.fromEntries(defs.map((filter) => [filter.name, values[filter.name] ?? []]));
}

/** An alert with no card yet, from "تنبيه جديد" in the list: the card is chosen in the editor. */
export function blankDraft(meId: number): AlertDraft {
  return { name: '', nameTouched: false, column: '', pick: 'last', op: 'gt', limit: '', filters: {}, frequency: 'hourly', hour: DEFAULT_HOUR, repeat: 'once', recipients: [meId], paused: false };
}

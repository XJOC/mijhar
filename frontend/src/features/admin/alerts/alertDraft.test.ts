import { afterEach, describe, expect, test, vi } from 'vitest';

import type { Alert, VisualConfig } from '../../../api/types';
import { autoName, blankDraft, bodyFromAlert, columnSuggestions, draftFromAlert, emptyDraft, fillFilters, groupLimit, isLimit, normalizeLimit, opsFor, picksFor, plainLimit, previewKey, saveProblem, sentLimit, toBody, typedLimit, underWithToday, type CardRef } from './alertDraft';

const VISUAL: VisualConfig = { x: 'day', y: ['revenue'], money: ['revenue'] };

const SAVED: Alert = {
  id: 3, widget_id: 41, card_title: 'c', dashboard_id: 100, filter_labels: {}, name: 'a', value: {}, op: 'gt', limit: '10.500', filters: {}, frequency: 'hourly', hour: null, repeat: 'once',
  recipients: [], paused: false, state: 'ok', state_since: null, last_value: null, last_checked_at: null, last_error_code: null, next_check_at: null,
};

function card(chart_type: CardRef['chart_type'], title = 'الطلبات الملغاة'): CardRef {
  return { id: 41, dashboard_id: 11, project_id: 1, title, chart_type, visual_config: VISUAL };
}

test('a number card is sent with an empty value, and a limit as the decimal text the person wrote', () => {
  const draft = { ...emptyDraft(card('kpi'), { day: ['@day:0'] }, 1), limit: '50', name: 'الطلبات اليوم فوق 50', nameTouched: true };
  expect(toBody(draft, card('kpi'))).toEqual({
    widget_id: 41,
    name: 'الطلبات اليوم فوق 50',
    value: {},
    op: 'gt',
    limit: '50',
    filters: { day: ['@day:0'] },
    frequency: 'hourly',
    hour: null,
    repeat: 'once',
    recipients: [1],
    paused: false,
  });
});

test('a card that is not a number names a column and how its rows become one number', () => {
  const body = toBody({ ...emptyDraft(card('bar'), {}, 1), column: 'revenue', pick: 'sum', limit: '1,000.5', name: 'x' }, card('bar'));
  expect(body.value).toEqual({ column: 'revenue', pick: 'sum' });
  expect(body.limit).toBe('1000.5');
});

test('rows appear sends no limit and no column, and daily sends its hour', () => {
  const draft = { ...emptyDraft(card('table'), {}, 1), op: 'rows' as const, limit: '77', frequency: 'daily' as const, hour: 8, name: 'x' };
  const body = toBody(draft, card('table'));
  expect(body.limit).toBeNull();
  expect(body.value).toEqual({});
  expect(body.hour).toBe(8);
  expect(toBody({ ...draft, frequency: 'hourly' }, card('table')).hour).toBeNull();
});

test('a table starts at rows appear; other cards start at above', () => {
  expect(emptyDraft(card('table'), {}, 1).op).toBe('rows');
  expect(emptyDraft(card('line'), {}, 1).op).toBe('gt');
  expect(emptyDraft(card('kpi'), {}, 1).op).toBe('gt');
});

test('the options follow the card: rows only on a table, "last" never on bars', () => {
  expect(opsFor('table')).toEqual(['gt', 'lt', 'rows']);
  expect(opsFor('kpi')).toEqual(['gt', 'lt']);
  expect(picksFor('bar')).toEqual(['sum', 'max', 'min']);
  expect(picksFor('line')).toEqual(['last', 'sum', 'max', 'min']);
});

test('the limit is a decimal after thousands separators, spaces and Arabic-Indic digits are cleaned', () => {
  expect(normalizeLimit(' 1,250,000 ')).toBe('1250000');
  expect(normalizeLimit('٥٠')).toBe('50');
  expect(normalizeLimit('٣٫٥')).toBe('3.5');
  expect(isLimit('50')).toBe(true);
  expect(isLimit('-0.5')).toBe(true);
  expect(isLimit('')).toBe(false);
  expect(isLimit('1e3')).toBe(false);
  expect(isLimit('abc')).toBe(false);
});

test('a decimal sign of another language is read as one where no thousands follow it', () => {
  for (const typed of ['1250,5', '1.250,5', '1,250.5', '1250.5', '\u0661\u0662\u0665\u0660\u066b\u0665']) {
    expect(normalizeLimit(typed), typed).toBe('1250.5');
  }
  expect(normalizeLimit('0,500')).toBe('0.500');
  expect(normalizeLimit('-0,500')).toBe('-0.500');
  expect(normalizeLimit('\u22121,250')).toBe('-1250');
  expect(normalizeLimit('12,50,000')).toBe('1250000');
  // One comma before three digits separates thousands in Arabic and English; a point there never does.
  expect(normalizeLimit('1,250')).toBe('1250');
  expect(normalizeLimit('1.250')).toBe('1.250');
  expect(isLimit('1.2.3')).toBe(false);
  expect(isLimit('1.250.000')).toBe(false);
});

describe('on a German page', () => {
  afterEach(() => {
    vi.stubGlobal('navigator', { languages: ['ar'], language: 'ar' });
    vi.resetModules();
  });

  test('the limit field reads and writes the signs German uses', async () => {
    vi.stubGlobal('navigator', { languages: ['de'], language: 'de' });
    vi.resetModules();
    const german = await import('./alertDraft');
    expect(german.normalizeLimit('1.250')).toBe('1250');
    expect(german.normalizeLimit('1.250,50')).toBe('1250.50');
    expect(german.normalizeLimit('1250.5')).toBe('1250.5');
    expect(german.normalizeLimit('1,250')).toBe('1.250');
    expect(german.isLimit('1,250,000')).toBe(false);
    expect(german.groupLimit('-1250000,5')).toBe('-1.250.000,5');
    expect(german.plainLimit('-1.250.000,5')).toBe('-1250000,5');
    expect(german.sentLimit({ op: 'gt', limit: `${german.plainLimit('1.000')}0` })).toBe('10000');
    expect(german.typedLimit('10.000', 6)).toEqual({ limit: '10000', caret: 5 });
    expect(german.typedLimit('10,000', 6)).toEqual({ limit: '10,000', caret: 6 });
    // The server's own "10.500" is ten and a half, never ten thousand five hundred.
    const draft = german.draftFromAlert(SAVED);
    expect(draft.limit).toBe('10,500');
    expect(german.sentLimit(draft)).toBe('10.500');
  });
});

test('the name is written from the condition until the person writes their own', () => {
  expect(autoName('الطلبات الملغاة', 'gt', '50')).toBe('الطلبات الملغاة فوق 50');
  expect(autoName('إيرادات', 'lt', '280000')).toBe('إيرادات تحت 280000');
  expect(autoName('طلبات عالقة', 'rows', '')).toBe('طلبات عالقة: تظهر صفوف');
  expect(autoName('الطلبات', 'gt', '')).toBe('الطلبات');
});

test('save says the first thing that is missing, and nothing when it is complete', () => {
  const full = { ...emptyDraft(card('kpi'), {}, 1), limit: '50', name: 'x' };
  expect(saveProblem(full, card('kpi'))).toBeNull();
  expect(saveProblem({ ...full, name: '  ' }, card('kpi'))).toBe('alert.problem_name');
  expect(saveProblem({ ...full, limit: '' }, card('kpi'))).toBe('alert.problem_limit');
  expect(saveProblem({ ...full, recipients: [] }, card('kpi'))).toBe('alert.problem_recipients');
  expect(saveProblem({ ...full, name: '', limit: '', recipients: [] }, card('kpi'))).toBe('alert.problem_name');
  expect(saveProblem({ ...full, op: 'rows', limit: '' }, card('table'))).toBeNull();
  expect(saveProblem({ ...emptyDraft(card('bar'), {}, 1), limit: '5', name: 'x', column: '' }, card('bar'))).toBe('alert.problem_column');
});

test('an alert opens as the draft that saves it back unchanged', () => {
  const alert: Alert = {
    id: 3, widget_id: 41, card_title: 'c', dashboard_id: 100, filter_labels: {}, name: 'a', value: { column: 'revenue', pick: 'max' }, op: 'lt', limit: '10.50', filters: { day: ['@day:7'] },
    frequency: 'daily', hour: 9, repeat: 'daily', recipients: [{ user_id: 2, name: 'n', email: 'e', left: false }, { user_id: 5, name: 'm', email: 'f', left: true }],
    paused: true, state: 'ok', state_since: null, last_value: null, last_checked_at: null, last_error_code: null, next_check_at: null,
  };
  const draft = draftFromAlert(alert);
  expect(draft.nameTouched).toBe(true);
  expect(toBody(draft, card('bar'))).toEqual({
    widget_id: 41, name: 'a', value: { column: 'revenue', pick: 'max' }, op: 'lt', limit: '10.50', filters: { day: ['@day:7'] },
    frequency: 'daily', hour: 9, repeat: 'daily', recipients: [2, 5], paused: true,
  });
});

test('the preview key ignores what does not change the message, and follows what does', () => {
  const base = { ...emptyDraft(card('kpi'), {}, 1), limit: '50', name: 'x' };
  const body = toBody(base, card('kpi'));
  expect(previewKey({ ...body, recipients: [1, 2], paused: true })).toBe(previewKey(body));
  expect(previewKey({ ...body, name: 'y' })).not.toBe(previewKey(body));
  expect(previewKey({ ...body, limit: '60' })).not.toBe(previewKey(body));
  expect(previewKey({ ...body, filters: { a: ['@day:1'] } })).not.toBe(previewKey(body));
});

test('the column suggestions are the card\'s own columns, once each', () => {
  expect(columnSuggestions(card('bar'))).toEqual(['revenue', 'day']);
});

test('a saved alert goes back as the body it came from, with only what changed', () => {
  const alert: Alert = {
    id: 3, widget_id: 41, card_title: 'c', dashboard_id: 100, filter_labels: {}, name: 'a', value: {}, op: 'gt', limit: '50', filters: { day: ['@day:0'] }, frequency: 'hourly', hour: null, repeat: 'once',
    recipients: [{ user_id: 2, name: 'n', email: 'e', left: false }, { user_id: 5, name: 'm', email: 'f', left: false }],
    paused: false, state: 'met', state_since: null, last_value: '57', last_checked_at: null, last_error_code: null, next_check_at: null,
  };
  const same = bodyFromAlert(alert, {});
  expect(same).toEqual({ widget_id: 41, name: 'a', value: {}, op: 'gt', limit: '50', filters: { day: ['@day:0'] }, frequency: 'hourly', hour: null, repeat: 'once', recipients: [2, 5], paused: false });
  expect(bodyFromAlert(alert, { paused: true }).paused).toBe(true);
  expect(bodyFromAlert(alert, { recipients: [2] }).recipients).toEqual([2]);
});

test('the limit gets its thousands separators when the field loses focus, and anything else is left alone', () => {
  expect(groupLimit('1250000.5')).toBe('1,250,000.5');
  expect(groupLimit('50')).toBe('50');
  expect(groupLimit('-12000')).toBe('-12,000');
  expect(groupLimit('abc')).toBe('abc');
  expect(groupLimit('')).toBe('');
  expect(normalizeLimit(groupLimit('1250000.5'))).toBe('1250000.5');
});

test('a limit is typed without its separators, so a digit more or less is a digit of the number', () => {
  const edits: [saved: string, edit: (text: string) => string, sent: string][] = [
    ['1000', (text) => `${text}0`, '10000'],
    ['10000', (text) => text.slice(0, -1), '1000'],
    ['12500', (text) => `${text}0`, '125000'],
    ['-1250000.5', (text) => `${text}5`, '-1250000.55'],
  ];
  for (const [saved, edit, sent] of edits) {
    expect(sentLimit({ op: 'gt', limit: edit(plainLimit(groupLimit(saved))) }), saved).toBe(sent);
  }
  expect(plainLimit('12abc')).toBe('12abc');
  expect(plainLimit('')).toBe('');
});

test('separators typed by hand leave with the last digit of a thousand, and decimals keep their sign', () => {
  // "<" is the Backspace key.
  const typing: [keys: string, field: string][] = [
    ['10,000', '10000'],
    ['10,000<', '1000'],
    ['1,250,0000', '12500000'],
    ['1,250,000.75', '1250000.75'],
    ['1250,5', '1250,5'],
    ['0,500', '0,500'],
    ['\u0661\u0660\u066c\u0660\u0660\u0660<', '\u0661\u0660\u0660\u0660'],
  ];
  for (const [keys, field] of typing) {
    const typed = [...keys].reduce((before, key) => {
      const text = key === '<' ? before.slice(0, -1) : `${before}${key}`;
      return typedLimit(text, text.length).limit;
    }, '');
    expect(typed, keys).toBe(field);
  }
});

test('the caret stays beside its digit when the separators leave', () => {
  expect(typedLimit('1,250,000', 5)).toEqual({ limit: '1250000', caret: 4 });
  expect(typedLimit('1,250,000', 9)).toEqual({ limit: '1250000', caret: 7 });
  expect(typedLimit('1,250,000.75', 5)).toEqual({ limit: '1,250,000.75', caret: 5 });
  expect(typedLimit('12abc', 3)).toEqual({ limit: '12abc', caret: 3 });
});

test('a limit is worth the same with its separators and without, and rows appear has none', () => {
  expect(sentLimit({ op: 'lt', limit: groupLimit('500000') })).toBe('500000');
  expect(sentLimit({ op: 'gt', limit: '٥٠٠٬٠٠٠' })).toBe('500000');
  expect(sentLimit({ op: 'rows', limit: '77' })).toBeNull();
});

test('"below" with today in a date filter is the case the editor warns about', () => {
  expect(underWithToday('lt', { day: ['@day:0'] })).toBe(true);
  expect(underWithToday('lt', { from: ['@day:7'], to: ['@day:1'] })).toBe(false);
  expect(underWithToday('gt', { day: ['@day:0'] })).toBe(false);
  expect(underWithToday('rows', { day: ['@day:0'] })).toBe(false);
});

test('filters are sent for exactly the dashboard\'s filters, empty where the draft has no value', () => {
  const defs = [
    { name: 'from', label: 'من', kind: 'date' as const, multiple: false, allowed_values: [] },
    { name: 'city', label: 'المدينة', kind: 'text' as const, multiple: false, allowed_values: [] },
  ];
  expect(fillFilters(defs, { from: ['@day:7'], gone: ['x'] })).toEqual({ from: ['@day:7'], city: [] });
  expect(fillFilters([], { a: ['b'] })).toEqual({});
});

test('a blank draft has no card, the admin as its only recipient, and nothing to save yet', () => {
  const blank = blankDraft(9);
  expect(blank.recipients).toEqual([9]);
  expect(blank.name).toBe('');
  expect(blank.nameTouched).toBe(false);
});

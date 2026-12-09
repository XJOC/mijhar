import { describe, expect, it } from 'vitest';

import type { Widget } from '../../api/types';
import { t } from '../../i18n';
import { cardListTitle, cardSizeWords, cardTypeLabel } from './cardLabels';

function card(kind: Widget['chart_type'], extra: Partial<Widget> = {}): Widget {
  return {
    id: 1,
    dashboard_id: 3,
    tab_id: null,
    title: kind === 'text' || kind === 'heading' ? '' : 'الإيرادات',
    chart_type: kind,
    body: null,
    visual_config: { x: null, y: [], money: [] },
    position: 0,
    width: 2,
    height: 1,
    col: null,
    row: null,
    project_id: 1,
    ...extra,
  };
}

describe('cardListTitle', () => {
  it('is the title of a query card, the first line of a text, and the text of a heading', () => {
    expect(cardListTitle(card('kpi'))).toBe('الإيرادات');
    expect(cardListTitle(card('text', { body: '### كيف تُحسب\nتفاصيل' }))).toBe('كيف تُحسب');
    expect(cardListTitle(card('heading', { body: 'آخر الطلبات', width: 4 }))).toBe('آخر الطلبات');
  });

  it('says so when a text has nothing to show', () => {
    expect(cardListTitle(card('text', { body: '\n\n' }))).toBe(t('widgets.text_empty'));
  });
});

describe('cardTypeLabel', () => {
  it('names each kind', () => {
    expect(t(cardTypeLabel(card('kpi')))).toBe(t('widgets.type_kpi'));
    expect(t(cardTypeLabel(card('text')))).toBe('نص');
    expect(t(cardTypeLabel(card('heading')))).toBe('عنوان');
  });
});

describe('cardSizeWords', () => {
  it('says the width and the height in words', () => {
    expect(cardSizeWords(card('kpi', { width: 1, height: 1 }))).toBe('عمود واحد وصف واحد');
    expect(cardSizeWords(card('bar', { width: 2, height: 2 }))).toBe('عمودان وصفان');
    expect(cardSizeWords(card('table', { width: 4, height: 3 }))).toBe('بعرض اللوحة و3 صفوف');
  });

  it('says a heading spans the board', () => {
    expect(cardSizeWords(card('heading', { width: 4, height: 1 }))).toBe('بعرض اللوحة');
  });
});

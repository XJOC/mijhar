import { describe, expect, it } from 'vitest';

import type { Widget } from '../../api/types';
import { cardOf } from '../dashboards/cardKind';
import {
  emptyTextForm,
  HEADING_MAX,
  normalizeHeading,
  textEditorStatus,
  textFormOf,
  TEXT_MAX,
  toNewTextCard,
  toTextCardUpdate,
  validateText,
} from './textCardInput';

function saved(kind: 'text' | 'heading', tabId: number | null): Widget {
  return {
    id: 7,
    dashboard_id: 3,
    tab_id: tabId,
    title: '',
    chart_type: kind,
    sql_query: '',
    body: kind === 'text' ? 'ملاحظة' : 'آخر الطلبات',
    visual_config: { x: null, y: [], money: [] },
    position: 5,
    width: kind === 'text' ? 3 : 24,
    height: kind === 'text' ? 1 : 1,
    col: null,
    row: null,
    project_id: 1,
  };
}

function textCardOf(widget: Widget) {
  const card = cardOf(widget);
  if (card.kind !== 'text') {
    throw new Error('not a text card');
  }
  return card.widget;
}

describe('the limits', () => {
  it('lets a text be 1 to 5000 characters and refuses a blank or longer one', () => {
    const form = emptyTextForm('text', null);
    expect(validateText({ ...form, text: 'ا'.repeat(TEXT_MAX) })).toBeNull();
    expect(validateText({ ...form, text: 'ا'.repeat(TEXT_MAX + 1) })).toBe('too_long');
    expect(validateText({ ...form, text: '' })).toBe('empty');
    expect(validateText({ ...form, text: ' \n\t ' })).toBe('empty');
  });

  it('lets a heading be 1 to 120 characters and refuses a blank or longer one', () => {
    const form = emptyTextForm('heading', null);
    expect(validateText({ ...form, heading: 'ا'.repeat(HEADING_MAX) })).toBeNull();
    expect(validateText({ ...form, heading: 'ا'.repeat(HEADING_MAX + 1) })).toBe('too_long');
    expect(validateText({ ...form, heading: '   ' })).toBe('empty');
  });

  it('counts a character the way the server does, one per code point', () => {
    const form = emptyTextForm('heading', null);
    expect(validateText({ ...form, heading: '😀'.repeat(HEADING_MAX) })).toBeNull();
  });

  it('checks only the field of the kind being edited', () => {
    expect(validateText({ ...emptyTextForm('text', null), text: 'نص', heading: '' })).toBeNull();
    expect(validateText({ ...emptyTextForm('heading', null), text: '', heading: 'عنوان' })).toBeNull();
  });

  it('turns a new line in a heading into a space, so it stays one line', () => {
    expect(normalizeHeading('سطر\nثانٍ\r\nثالث')).toBe('سطر ثانٍ ثالث');
  });
});

describe('what is sent', () => {
  it('creates a text card at the end of its tab with no SQL, no project and no axes', () => {
    const form = { ...emptyTextForm('text', 12), text: '### كيف تُحسب\nنص' , width: 3, height: 2 };
    expect(toNewTextCard(3, form, 9)).toEqual({
      dashboard_id: 3,
      title: '',
      chart_type: 'text',
      sql_query: '',
      body: '### كيف تُحسب\nنص',
      visual_config: { x: null, y: [] },
      position: 9,
      width: 3,
      height: 2,
      tab_id: 12,
    });
  });

  it('creates a heading across the board and one row high, with the heading trimmed', () => {
    const form = { ...emptyTextForm('heading', null), heading: '  آخر الطلبات  ', width: 1, height: 3 };
    expect(toNewTextCard(3, form, 0)).toMatchObject({ chart_type: 'heading', body: 'آخر الطلبات', width: 24, height: 1, tab_id: null });
  });

  it('keeps the text as written, spaces and all', () => {
    const form = { ...emptyTextForm('text', null), text: '  سطر  \n\n- بند  ' };
    expect(toNewTextCard(3, form, 0).body).toBe('  سطر  \n\n- بند  ');
  });

  it('saves an edit in place when the tab is the same', () => {
    const widget = saved('text', 12);
    const form = { ...textFormOf(textCardOf(widget)), text: 'جديد' };
    expect(toTextCardUpdate(widget, form, 99)).toMatchObject({ body: 'جديد', position: 5, tab_id: 12, width: 3 });
  });

  it('saves an edit that changes the tab at the end of the new tab', () => {
    const widget = saved('text', 12);
    const form = { ...textFormOf(textCardOf(widget)), tab_id: 13 };
    expect(toTextCardUpdate(widget, form, 4)).toMatchObject({ tab_id: 13, position: 4 });
  });
});

describe('reading a saved card back into the form', () => {
  it('puts a text card in the text field and a heading in the heading field', () => {
    expect(textFormOf(textCardOf(saved('text', 12)))).toEqual({ kind: 'text', text: 'ملاحظة', heading: '', tab_id: 12, width: 3, height: 1 });
    expect(textFormOf(textCardOf(saved('heading', null)))).toEqual({ kind: 'heading', text: '', heading: 'آخر الطلبات', tab_id: null, width: 24, height: 1 });
  });
});

describe('textEditorStatus', () => {
  const blank = emptyTextForm('text', null);

  it('says what is missing and blocks saving while the text is blank', () => {
    expect(textEditorStatus(blank, false)).toEqual({ note: 'text_editor.note_empty_text', noteWarn: false, saveDisabled: true, primary: false });
    expect(textEditorStatus({ ...blank, kind: 'heading' }, false).note).toBe('text_editor.note_empty_heading');
  });

  it('warns and blocks saving past the limit', () => {
    expect(textEditorStatus({ ...blank, text: 'ا'.repeat(TEXT_MAX + 1) }, true)).toEqual({
      note: 'text_editor.note_too_long',
      noteWarn: true,
      saveDisabled: true,
      primary: false,
    });
  });

  it('makes saving the one primary action only when there is a change to save', () => {
    const form = { ...blank, text: 'نص' };
    expect(textEditorStatus(form, true)).toEqual({ note: 'editor.note_dirty', noteWarn: false, saveDisabled: false, primary: true });
    expect(textEditorStatus(form, false)).toEqual({ note: 'editor.note_saved', noteWarn: false, saveDisabled: false, primary: false });
  });
});

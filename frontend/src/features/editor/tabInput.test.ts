import { describe, expect, it } from 'vitest';

import { ApiError } from '../../api/client';
import type { Tab } from '../../api/types';
import { t } from '../../i18n';
import { checkTabName, newTabName, reorderIndex, shiftIndex, tabErrorMessage, tabRequests, TAB_NAME_MESSAGE } from './tabInput';

const tabs: Tab[] = [
  { id: 11, name: 'نظرة عامة', position: 0 },
  { id: 12, name: 'المدن', position: 1 },
  { id: 13, name: 'ملاحظات', position: 2 },
];

describe('what each tab operation sends', () => {
  it('adds a tab to a dashboard that has tabs with its name alone', () => {
    expect(tabRequests.add(3, '  الشحن  ')).toEqual({ method: 'POST', path: '/admin/dashboards/3/tabs', body: { name: 'الشحن' } });
  });

  it('splits a dashboard without tabs by naming both tabs: the first takes every card', () => {
    expect(tabRequests.split(3, 'تبويب جديد', 'عام')).toEqual({
      method: 'POST',
      path: '/admin/dashboards/3/tabs',
      body: { name: 'تبويب جديد', first_name: 'عام' },
    });
  });

  it('renames a tab and keeps it where it is, by sending its place in the list', () => {
    expect(tabRequests.rename(tabs[1] as Tab, 1, ' الأسواق ')).toEqual({ method: 'PUT', path: '/admin/tabs/12', body: { name: 'الأسواق', position: 1 } });
  });

  it('reorders a tab by sending its name unchanged and its new place', () => {
    expect(tabRequests.reorder(tabs[2] as Tab, 0)).toEqual({ method: 'PUT', path: '/admin/tabs/13', body: { name: 'ملاحظات', position: 0 } });
  });

  it('deletes a tab with its cards, or moves the cards to another tab first', () => {
    expect(tabRequests.remove(12, null)).toEqual({ method: 'DELETE', path: '/admin/tabs/12' });
    expect(tabRequests.remove(12, 11)).toEqual({ method: 'DELETE', path: '/admin/tabs/12?move_to=11' });
  });
});

describe('checkTabName', () => {
  it('accepts a name of 1 to 60 characters that no other tab has', () => {
    expect(checkTabName('الشحن', tabs, null)).toBeNull();
    expect(checkTabName('ا'.repeat(60), tabs, null)).toBeNull();
  });

  it('refuses a name that is empty or only spaces', () => {
    expect(checkTabName('', tabs, null)).toBe('empty');
    expect(checkTabName('   ', tabs, null)).toBe('empty');
  });

  it('refuses a name longer than 60 characters, counting each emoji as one', () => {
    expect(checkTabName('ا'.repeat(61), tabs, null)).toBe('too_long');
    expect(checkTabName('😀'.repeat(60), tabs, null)).toBeNull();
  });

  it("refuses another tab's name but not the tab's own", () => {
    expect(checkTabName('المدن', tabs, null)).toBe('taken');
    expect(checkTabName(' المدن ', tabs, 11)).toBe('taken');
    expect(checkTabName('المدن', tabs, 12)).toBeNull();
  });

  it('has a sentence for each problem', () => {
    expect(TAB_NAME_MESSAGE.taken).toBe('tabs.error_taken');
    expect(t(TAB_NAME_MESSAGE.taken)).toBe('في اللوحة تبويب آخر بهذا الاسم. اختر اسماً غيره.');
    expect(t(TAB_NAME_MESSAGE.empty)).toBe('اكتب اسماً للتبويب.');
  });
});

describe('tabErrorMessage', () => {
  it("shows the form's own sentence for each code of the contract, not the shared one", () => {
    expect(tabErrorMessage(new ApiError(409, 'conflict'), 'name')).toBe('في اللوحة تبويب آخر بهذا الاسم. اختر اسماً غيره.');
    expect(tabErrorMessage(new ApiError(404, 'not_found'), 'name')).toBe('التبويب لم يعد في هذه اللوحة. حدّث الصفحة.');
    expect(tabErrorMessage(new ApiError(404, 'not_found'), 'target')).toBe('التبويب لم يعد في هذه اللوحة. حدّث الصفحة.');
    expect(tabErrorMessage(new ApiError(422, 'invalid_input'), 'name')).toBe(t('tabs.error_name_invalid'));
    expect(tabErrorMessage(new ApiError(422, 'invalid_input'), 'target')).toBe(t('tabs.error_target_invalid'));
  });

  it('falls back to the shared sentence for anything else', () => {
    expect(tabErrorMessage(new ApiError(403, 'forbidden'), 'name')).toBe(t('errors.forbidden'));
    expect(tabErrorMessage(new TypeError('failed to fetch'), 'name')).toBe(t('errors.network'));
  });

  it('never shows a code or a status', () => {
    for (const code of ['conflict', 'not_found', 'invalid_input']) {
      const text = tabErrorMessage(new ApiError(422, code), 'name');
      expect(text).not.toContain(code);
      expect(text).not.toMatch(/\d{3}/);
    }
  });
});

describe('newTabName', () => {
  it('is the first free "تبويب جديد", then numbered', () => {
    expect(newTabName(tabs)).toBe('تبويب جديد');
    const taken: Tab[] = [...tabs, { id: 14, name: 'تبويب جديد', position: 3 }];
    expect(newTabName(taken)).toBe('تبويب جديد 2');
    expect(newTabName([...taken, { id: 15, name: 'تبويب جديد 2', position: 4 }])).toBe('تبويب جديد 3');
  });
});

describe('where a moved tab lands', () => {
  it('moves one place before or after, and not past the ends', () => {
    expect(shiftIndex(tabs, 12, -1)).toBe(0);
    expect(shiftIndex(tabs, 12, 1)).toBe(2);
    expect(shiftIndex(tabs, 11, -1)).toBeNull();
    expect(shiftIndex(tabs, 13, 1)).toBeNull();
  });

  it('puts a dragged tab in the place of the tab it was dropped on, and does nothing on itself', () => {
    expect(reorderIndex(tabs, 13, 11)).toBe(0);
    expect(reorderIndex(tabs, 11, 13)).toBe(2);
    expect(reorderIndex(tabs, 11, 12)).toBe(1);
    expect(reorderIndex(tabs, 12, 12)).toBeNull();
  });
});

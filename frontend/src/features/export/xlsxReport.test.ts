import { expect, test } from 'vitest';

import { t } from '../../i18n';
import { lostFromReport, readExportReport } from './xlsxReport';

const REPORT = { sheets: 12, failed: [{ id: 5, title: 'مخزون منخفض', code: 'query_timeout' }], truncated: [{ id: 7, title: 'الطلبات', rows: 5000 }] };

function headers(value: string | null): Headers {
  const result = new Headers();
  if (value !== null) {
    result.set('X-Export-Report', value);
  }
  return result;
}

test('the report is URL-encoded JSON in one header', () => {
  expect(readExportReport(headers(encodeURIComponent(JSON.stringify(REPORT))))).toEqual(REPORT);
});

test('no header is no report, and so is one that does not read', () => {
  expect(readExportReport(headers(null))).toBeNull();
  expect(readExportReport(headers('%E0%A4%A'))).toBeNull();
  expect(readExportReport(headers('not json'))).toBeNull();
  expect(readExportReport(headers(encodeURIComponent('{"sheets":"3","failed":[],"truncated":[]}')))).toBeNull();
  expect(readExportReport(headers(encodeURIComponent('{"sheets":3,"failed":[{"id":1}],"truncated":[]}')))).toBeNull();
  expect(readExportReport(headers(encodeURIComponent('{"sheets":3,"failed":[],"truncated":[{"id":1,"title":"x","rows":-1}]}')))).toBeNull();
});

test('a failed card is listed with its code in words, a cut card with the row count it was cut at', () => {
  expect(lostFromReport(REPORT)).toEqual([
    { id: 5, title: 'مخزون منخفض', cause: t('errors.query_timeout') },
    { id: 7, title: 'الطلبات', cause: t('strip.cut_at').replace('{count}', '5,000') },
  ]);
});

test('a code the page cannot translate is never shown as it is', () => {
  const [lost] = lostFromReport({ sheets: 2, failed: [{ id: 1, title: 'x', code: 'made_up_code' }], truncated: [] });
  expect(lost?.cause).toBe(t('errors.unknown'));
});

test('a file with no report lost nothing the page can name', () => {
  expect(lostFromReport(null)).toEqual([]);
});

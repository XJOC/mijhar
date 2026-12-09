import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { t } from '../../i18n';
import { ReceiptStrip } from './ReceiptStrip';
import type { ExportFormat, ExportOutcome, JobState } from './useExportJob';

const OUTCOME: ExportOutcome = { fileName: 'مبيعات الشهر.pdf', pages: 4, sheets: 0, cards: 12, tabs: 3, lost: [] };
const noop = () => undefined;

function strip(state: JobState, format: ExportFormat = 'pdf'): string {
  return renderToStaticMarkup(<ReceiptStrip state={state} format={format} filters="المدينة الرياض" tabbed tab={null} onCancel={noop} onRebuild={noop} onClose={noop} />);
}

test('nothing is drawn while idle', () => {
  expect(strip({ phase: 'idle' })).toBe('');
});

test('a running export shows the count and a progress bar with its numbers, and can be cancelled', () => {
  const html = strip({ phase: 'running', done: 7, total: 12 });
  expect(html).toContain('role="status"');
  expect(html).toContain('role="progressbar"');
  expect(html).toContain('aria-valuenow="7"');
  expect(html).toContain('aria-valuemax="12"');
  expect(html).toContain(t('receipt.cancel'));
});

test('a finished export names the file, the pages, the cards and the filters', () => {
  const html = strip({ phase: 'ready', outcome: OUTCOME });
  expect(html).toContain('مبيعات الشهر.pdf');
  expect(html).toContain('4 صفحات');
  expect(html).toContain('12 بطاقة استعلام في 3 تبويبات');
  expect(html).toContain('المدينة الرياض');
});

test('a file that lost a card is never a clean success: it says incomplete and lists each loss', () => {
  const html = strip({ phase: 'partial', outcome: { ...OUTCOME, lost: [{ id: 5, title: 'مخزون منخفض', cause: 'انتهت مهلة الاستعلام' }] } });
  expect(html).toContain(t('strip.partial_word'));
  expect(html).toContain('مخزون منخفض');
  expect(html).toContain('انتهت مهلة الاستعلام');
  expect(html).toContain(t('strip.rebuild'));
  expect(html).not.toContain('text-up');
});

test('a failure is an alert with its cause and a way to try again', () => {
  const html = strip({ phase: 'failed', cause: 'انتهت مهلة الاتصال' });
  expect(html).toContain('role="alert"');
  expect(html).toContain('انتهت مهلة الاتصال');
  expect(html).toContain(t('receipt.retry'));
});

const WORKBOOK: ExportOutcome = { fileName: 'مبيعات الشهر.xlsx', pages: 0, sheets: 13, cards: 12, tabs: 3, lost: [] };

test('a running workbook shows the time passing and no progress bar, and can be cancelled', () => {
  const html = strip({ phase: 'running', done: 0, total: 0 }, 'xlsx');
  expect(html).toContain(t('strip.running_xlsx'));
  expect(html).toContain('أقل من ثانية');
  expect(html).not.toContain('role="progressbar"');
  expect(html).toContain(t('receipt.cancel'));
});

test('a finished workbook names the file, its sheets and the filters', () => {
  const html = strip({ phase: 'ready', outcome: WORKBOOK }, 'xlsx');
  expect(html).toContain('مبيعات الشهر.xlsx');
  expect(html).toContain('13 ورقة');
  expect(html).toContain('المدينة الرياض');
  expect(html).not.toContain('صفحة A4');
});

test('a workbook that lost a card says where else it is recorded, not that the drawing shows the reason', () => {
  const lost = [{ id: 5, title: 'مخزون منخفض', cause: 'انتهت مهلة الاستعلام' }];
  const html = strip({ phase: 'partial', outcome: { ...WORKBOOK, lost } }, 'xlsx');
  expect(html).toContain(t('strip.partial_detail_xlsx'));
  expect(html).not.toContain(t('strip.partial_detail'));
  expect(html).toContain('مخزون منخفض');
});

test('a failed workbook names Excel', () => {
  expect(strip({ phase: 'failed', cause: 'x' }, 'xlsx')).toContain(t('strip.failed_title_xlsx'));
});

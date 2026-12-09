import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { t } from '../../i18n';
import { ReceiptStrip } from './ReceiptStrip';
import type { ExportOutcome, JobState } from './useExportJob';

const OUTCOME: ExportOutcome = { fileName: 'مبيعات الشهر.pdf', pages: 4, cards: 12, tabs: 3, lost: [] };
const noop = () => undefined;

function strip(state: JobState): string {
  return renderToStaticMarkup(<ReceiptStrip state={state} filters="المدينة الرياض" tabbed tab={null} onCancel={noop} onRebuild={noop} onClose={noop} />);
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

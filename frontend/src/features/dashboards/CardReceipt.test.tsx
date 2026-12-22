import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { t } from '../../i18n';
import { CardReceipt } from './CardReceipt';
import type { Receipt } from '../export/receipt';

const noop = () => undefined;

function line(receipt: Receipt, page = false): string {
  return renderToStaticMarkup(<CardReceipt receipt={receipt} page={page} onCancel={noop} onRetry={noop} onClose={noop} />);
}

test('a PDF that is being prepared can be cancelled', () => {
  const html = line({ kind: 'running', format: 'pdf' });
  expect(html).toContain(t('receipt.running_pdf'));
  expect(html).toContain(t('receipt.cancel'));
});

test('a CSV that is being prepared has no cancel, since the browser cannot stop a download', () => {
  const html = line({ kind: 'running', format: 'csv' });
  expect(html).toContain(t('receipt.running_csv'));
  expect(html).not.toContain(t('receipt.cancel'));
});

test('a finished download names the file', () => {
  expect(line({ kind: 'done', name: 'الإيرادات اليومية.pdf' })).toContain('نُزّل «الإيرادات اليومية.pdf»');
});

test('a cut file is a warning with a close button', () => {
  const html = line({ kind: 'cut', text: 'تم تصدير أول 5,000 صف فقط.' });
  expect(html).toContain('تم تصدير أول 5,000 صف فقط.');
  expect(html).toContain('text-warn');
  expect(html).toContain(t('receipt.close'));
});

test('a failure is an alert with its cause and a retry', () => {
  const html = line({ kind: 'failed', text: 'انتهت مهلة الاستعلام' });
  expect(html).toContain('role="alert"');
  expect(html).toContain(t('receipt.retry'));
});

test('on a page the whole sentence shows, and any file can be cancelled', () => {
  const cut: Receipt = { kind: 'cut', text: 'تم تصدير أول 5,000 صف فقط.' };
  expect(line(cut)).toContain('truncate');
  expect(line(cut, true)).not.toContain('truncate');
  expect(line({ kind: 'running', format: 'csv' }, true)).toContain(t('receipt.cancel'));
});

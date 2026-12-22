import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import type { Receipt } from '../export/receipt';

interface CardReceiptProps {
  receipt: Receipt;
  onCancel: () => void;
  onRetry: () => void;
  onClose: () => void;
}

const RUNNING = { csv: 'receipt.running_csv', xlsx: 'receipt.running_xlsx', pdf: 'receipt.running_pdf', json: 'receipt.running_json' } as const;

const ACTION =
  'shrink-0 rounded-sm px-1.5 text-label text-accent-text underline-offset-2 hover:underline focus-visible:underline';

/**
 * The line under the card header that says how a download went (docs/design/share.md,
 * "Card tools"): running, downloaded, cut, or failed. The card grows by this
 * one line, and nothing is covered.
 */
export function CardReceipt({ receipt, onCancel, onRetry, onClose }: CardReceiptProps) {
  const failed = receipt.kind === 'failed';
  return (
    <p role={failed ? 'alert' : 'status'} className="mt-1 flex min-h-6 items-center gap-2 text-label text-ink-2">
      {receipt.kind === 'running' && <Icon name="refresh" size={16} className="shrink-0 animate-spin text-muted" />}
      {receipt.kind === 'done' && <Icon name="check" size={16} className="shrink-0 text-up" />}
      {receipt.kind === 'cut' && <Icon name="warn" size={16} className="shrink-0 text-warn" />}
      {failed && <Icon name="warn" size={16} className="shrink-0 text-down" />}
      <span className="min-w-0 flex-1 truncate">
        {receipt.kind === 'running' && t(RUNNING[receipt.format])}
        {receipt.kind === 'done' && t('receipt.done').replace('{name}', receipt.name)}
        {(receipt.kind === 'cut' || failed) && receipt.text}
      </span>
      {receipt.kind === 'running' && receipt.format !== 'csv' && (
        <button type="button" onClick={onCancel} className={ACTION}>
          {t('receipt.cancel')}
        </button>
      )}
      {receipt.kind === 'cut' && (
        <button type="button" onClick={onClose} className={ACTION}>
          {t('receipt.close')}
        </button>
      )}
      {failed && (
        <button type="button" onClick={onRetry} className={ACTION}>
          {t('receipt.retry')}
        </button>
      )}
    </p>
  );
}

import { useRef, useState } from 'react';

import { ApiError } from '../../../api/client';
import { Button } from '../../../components/Button';
import { Skeleton } from '../../../components/Skeleton';
import { t, type MessageKey } from '../../../i18n';
import { readLayouts } from './file';
import { previewFile, type Review } from './layouts';

interface Props {
  id: number | null;
  onReview: (items: Review[]) => void;
  onBusy: (busy: boolean) => void;
}

export function LayoutFile({ id, onReview, onBusy }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<MessageKey>();
  const [busy, setBusy] = useState(false);
  async function inspect(files: File[]) {
    if (!files.length || busy) return;
    setError(undefined);
    setBusy(true);
    onBusy(true);
    try {
      const result = await previewFile(await readLayouts(files), id);
      if (result && 'items' in result) onReview(result.items);
      else setError(result?.error === 'limit' ? 'layouts.limit' : 'layouts.file_error');
    } catch (cause) {
      if (cause instanceof RangeError) setError('layouts.file_limit');
      else if (cause instanceof ApiError && cause.status !== 422) setError('layouts.file_request');
      else setError('layouts.file_error');
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }
  return (
    <div className="flex flex-col items-start gap-2">
      <h3 className="font-medium">{t('layouts.file')}</h3>
      <p id="layout-file-hint" className="max-w-prose text-control text-ink-2">{t('layouts.file_hint')}</p>
      <input ref={input} hidden type="file" accept=".json,application/json" multiple onChange={(event) => {
        const files = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = '';
        void inspect(files);
      }} />
      {error && <p role="alert" className="text-control text-down">{t(error)}</p>}
      {busy ? <div role="status" className="w-full text-control">{t('layouts.loading')}<Skeleton lines={3} /></div> : (
        <Button variant="primary" aria-describedby="layout-file-hint" onClick={() => input.current?.click()}>
          {t(error ? 'action.retry' : 'layouts.file_pick')}
        </Button>
      )}
    </div>
  );
}

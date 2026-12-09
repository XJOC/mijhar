import { useState } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';

import type { AlertPreview } from '../../../api/alerts';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';
import { EmailFrame, FrameWidthControl, type FrameWidth } from '../../mail/EmailFrame';

interface EmailPreviewProps {
  query: UseQueryResult<AlertPreview>;
  /** A change is waiting out the 800 ms, or its preview is on its way. */
  updating: boolean;
  /** The condition does not hold now, so the message shown is what would go once it does. */
  holdsNow: boolean | null;
  onTest: () => void;
  testing: boolean;
  canTest: boolean;
}

/** The email as the recipients will get it, in the sandboxed frame, at the phone's width or the desktop's. */
export function EmailPreview({ query, updating, holdsNow, onTest, testing, canTest }: EmailPreviewProps) {
  const [width, setWidth] = useState<FrameWidth>('desktop');
  return (
    <section aria-label={t('alert.email')} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 text-label text-muted">
        <span className="min-w-0 flex-1 text-pretty">{holdsNow === false ? t('alert.preview_note_not') : t('alert.preview_note')}</span>
        <span role="status" className="flex items-center gap-1.5">
          {updating && <Icon name="refresh" size={13} className="animate-spin motion-reduce:animate-none" />}
          {updating && t('alert.preview_updating')}
        </span>
        <div className="max-phone:hidden">
          <FrameWidthControl value={width} onChange={setWidth} />
        </div>
        <Button disabled={!canTest || testing} onClick={onTest}>
          <Icon name="send" />
          {testing ? t('alert.test_sending') : t('alert.test_send')}
        </Button>
      </div>
      {query.data !== undefined && (
        <>
          <p className="flex flex-col gap-0.5 rounded-md border border-seam bg-panel px-3.5 py-2.5 text-label">
            <span className="font-medium text-ink">{query.data.subject}</span>
            <span className="text-muted">{query.data.preheader}</span>
          </p>
          <EmailFrame html={query.data.html} title={query.data.subject} width={width} height={560} />
        </>
      )}
    </section>
  );
}

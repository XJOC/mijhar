import { useState, type ReactNode } from 'react';

import { Button } from '../../components/Button';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { EmailFrame, FrameWidthControl, type FrameWidth } from './EmailFrame';

interface EmailPreviewProps {
  /** The last message the server wrote; it stays on screen while the next one is on its way. */
  message: { subject: string; preheader: string; html: string } | undefined;
  /** What the message shown is: today's numbers, or what would go once the condition holds. */
  note: string;
  /** A change is waiting out the 800 ms, or its preview is on its way. */
  updating: boolean;
  onTest: () => void;
  testing: boolean;
  canTest: boolean;
  testLabel: string;
  /** What stands in the frame's place when there is no message: a skeleton, an error or a hint. */
  children?: ReactNode;
}

/** The email as the recipients will get it, in the sandboxed frame, at the phone's width or the desktop's. */
export function EmailPreview({ message, note, updating, onTest, testing, canTest, testLabel, children = null }: EmailPreviewProps) {
  const [width, setWidth] = useState<FrameWidth>('desktop');
  return (
    <section aria-label={t('alert.email')} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 text-label text-muted">
        <span className="min-w-0 flex-1 basis-48 text-pretty">{note}</span>
        <span role="status" className="flex items-center gap-1.5">
          {updating && <Icon name="refresh" size={14} className="animate-spin motion-reduce:animate-none" />}
          {updating && t('alert.preview_updating')}
        </span>
        <div className="max-phone:hidden">
          <FrameWidthControl value={width} onChange={setWidth} />
        </div>
        <Button disabled={!canTest || testing} onClick={onTest}>
          <Icon name="send" />
          {testing ? t('alert.test_sending') : testLabel}
        </Button>
      </div>
      {message === undefined ? (
        children
      ) : (
        <>
          <p className="flex flex-col gap-0.5 rounded-md border border-seam bg-panel px-3.5 py-2.5 text-label">
            <span className="font-medium text-ink">{message.subject}</span>
            <span className="text-muted">{message.preheader}</span>
          </p>
          <EmailFrame html={message.html} title={message.subject} width={width} height={560} />
        </>
      )}
    </section>
  );
}

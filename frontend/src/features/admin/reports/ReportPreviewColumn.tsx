import type { UseQueryResult } from '@tanstack/react-query';

import type { ReportPreview } from '../../../api/types';
import { ErrorState } from '../../../components/ErrorState';
import { Skeleton } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { EmailPreview } from '../../mail/EmailPreview';

interface ReportPreviewColumnProps {
  hidden: boolean;
  /** The dashboard the draft reads: nothing can be previewed before it is chosen and here. */
  dashboard: UseQueryResult;
  chosen: boolean;
  preview: UseQueryResult<ReportPreview>;
  /** The draft cannot be run yet: no card or no day. */
  idle: boolean;
  updating: boolean;
  onTest: () => void;
  testing: boolean;
}

function Placeholder({ dashboard, chosen, preview, idle }: Pick<ReportPreviewColumnProps, 'dashboard' | 'chosen' | 'preview' | 'idle'>) {
  const failed = [dashboard, preview].find((query) => query.isError);
  if (failed !== undefined) {
    return <ErrorState error={failed.error} onRetry={() => void failed.refetch()} />;
  }
  if (!chosen || (idle && dashboard.isSuccess)) {
    return <p className="rounded-md border border-dashed border-seam-strong px-4 py-6 text-control text-ink-2">{t(chosen ? 'report.preview_idle' : 'report.preview_choose')}</p>;
  }
  return <Skeleton lines={8} />;
}

/** The right side: the email as it would go now. On a phone it is the second tab. */
export function ReportPreviewColumn({ hidden, dashboard, chosen, preview, idle, updating, onTest, testing }: ReportPreviewColumnProps) {
  return (
    // Beside the long settings column the email stays in view and scrolls on its own.
    <div className={`flex min-w-0 flex-col gap-4 p-5 phone:sticky phone:top-0 phone:max-h-[calc(100dvh-var(--spacing-topbar))] phone:self-start phone:overflow-auto max-phone:p-4 ${hidden ? 'max-phone:hidden' : ''}`}>
      <EmailPreview
        // A message that no longer matches the draft gives way to the error.
        message={preview.isError || idle ? undefined : preview.data}
        note={t('report.preview_note')}
        updating={updating}
        testLabel={t('report.test_send')}
        onTest={onTest}
        testing={testing}
        canTest={!idle}
      >
        <Placeholder dashboard={dashboard} chosen={chosen} preview={preview} idle={idle} />
      </EmailPreview>
    </div>
  );
}

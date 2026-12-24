import type { UseQueryResult } from '@tanstack/react-query';

import type { ReportPreview } from '../../../api/types';
import { ErrorState } from '../../../components/ErrorState';
import { Skeleton } from '../../../components/Skeleton';
import { t, type MessageKey } from '../../../i18n';
import { EmailPreview } from '../../mail/EmailPreview';

interface ReportPreviewColumnProps {
  hidden: boolean;
  /** The dashboard the draft reads: nothing can be previewed before it is chosen and here. */
  dashboard: UseQueryResult;
  chosen: boolean;
  preview: UseQueryResult<ReportPreview>;
  /** Why there is no message to draw, or null. */
  problem: MessageKey | null;
  updating: boolean;
  onTest: () => void;
  testing: boolean;
}

function Placeholder({ dashboard, chosen, preview, problem }: Pick<ReportPreviewColumnProps, 'dashboard' | 'chosen' | 'preview' | 'problem'>) {
  const failed = [dashboard, preview].find((query) => query.isError);
  if (failed !== undefined) {
    return <ErrorState error={failed.error} onRetry={() => void failed.refetch()} />;
  }
  if (problem !== null && (!chosen || dashboard.isSuccess)) {
    return <p className="rounded-md border border-dashed border-seam-strong px-4 py-6 text-control text-ink-2">{t(problem)}</p>;
  }
  return <Skeleton lines={8} />;
}

/** The right side: the email as it would go now. In a narrow editor it is the second tab. */
export function ReportPreviewColumn({ hidden, dashboard, chosen, preview, problem, updating, onTest, testing }: ReportPreviewColumnProps) {
  return (
    // Beside the long settings column the email stays in view and scrolls on its own.
    <div className={`flex min-w-0 flex-col gap-4 p-5 @2xl:sticky @2xl:top-0 @2xl:max-h-[calc(100dvh-var(--spacing-topbar))] @2xl:self-start @2xl:overflow-auto max-phone:p-4 ${hidden ? '@max-2xl:hidden' : ''}`}>
      <EmailPreview
        // A message that no longer matches the draft gives way to the error.
        message={preview.isError || problem !== null ? undefined : preview.data}
        note={t('report.preview_note')}
        updating={updating}
        testLabel={t('report.test_send')}
        onTest={onTest}
        testing={testing}
        canTest={problem === null}
      >
        <Placeholder dashboard={dashboard} chosen={chosen} preview={preview} problem={problem} />
      </EmailPreview>
    </div>
  );
}

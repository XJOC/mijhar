import type { UseQueryResult } from '@tanstack/react-query';

import type { ReportPreview } from '../../../api/types';
import { ErrorState } from '../../../components/ErrorState';
import { Skeleton } from '../../../components/Skeleton';
import { t, type MessageKey } from '../../../i18n';
import { EmailPreview } from '../../mail/EmailPreview';

interface ReportPreviewColumnProps {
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
    return <p className="rounded-sheet bg-panel px-5 py-6 text-control text-ink-2">{t(problem)}</p>;
  }
  return <Skeleton lines={8} />;
}

/** The right side: the email as it would go now. In a narrow editor it is the second tab. */
export function ReportPreviewColumn({ dashboard, chosen, preview, problem, updating, onTest, testing }: ReportPreviewColumnProps) {
  return (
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
  );
}

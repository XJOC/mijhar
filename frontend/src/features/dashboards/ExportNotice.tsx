import type { UseMutationResult } from '@tanstack/react-query';

import { RequestError } from '../../components/form';
import { t } from '../../i18n';
import { formatNumber } from './charts/format';
import type { ExportSummary } from './exportCsv';

interface ExportNoticeProps {
  exported: UseMutationResult<ExportSummary, unknown, void>;
}

/** After an export: why it failed, or that the file holds only the first rows. */
export function ExportNotice({ exported }: ExportNoticeProps) {
  if (exported.isError) {
    return <RequestError error={exported.error} />;
  }
  const summary = exported.data;
  if (summary === undefined || !summary.truncated) {
    return null;
  }
  return (
    <p role="status" className="text-sm text-negative">
      {summary.rowCount === null ? (
        t('export.truncated')
      ) : (
        <>
          {t('export.truncated_before')}{' '}
          <span dir="ltr" className="tabular-nums">
            {formatNumber(summary.rowCount)}
          </span>{' '}
          {t('export.truncated_after')}
        </>
      )}
    </p>
  );
}

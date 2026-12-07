import type { UseMutationResult } from '@tanstack/react-query';

import { RequestError } from '../../components/form';
import { plural, t } from '../../i18n';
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
    <p role="status" className="text-control text-down">
      {summary.rowCount === null
        ? t('export.truncated')
        : plural('export.truncated_rows', summary.rowCount, formatNumber(summary.rowCount))}
    </p>
  );
}

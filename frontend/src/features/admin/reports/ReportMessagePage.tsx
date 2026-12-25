import { skipToken, useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';

import { fetchReport, fetchRunMessage, previewReport, reportKey } from '../../../api/reports';
import { ErrorState, NotFound } from '../../../components/ErrorState';
import { Skeleton } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { usePeekDashboard } from '../../dashboards/useDashboard';
import { dateTimeLabel, withWhen } from '../../mail/alertTime';
import { EmailFrame } from '../../mail/EmailFrame';
import { MessageShell } from '../../mail/MessageShell';
import { useMailStatus } from '../../mail/useMailStatus';
import { useNow } from '../../public/useNow';
import { bodyFromReport } from './reportDraft';
import { REPORTS_PATH, reportPath } from './reportPaths';

/**
 * The email of one report on its own: `…/message` as it would go with today's numbers, `…/runs/:runId` as that
 * send wrote it. No copy of a sent message is kept, so a past one has its own dates and today's numbers.
 */
export function ReportMessagePage() {
  const params = useParams();
  const id = Number(params.id);
  const runId = params.runId === undefined ? null : Number(params.runId);
  const valid = Number.isSafeInteger(id) && id > 0 && (runId === null || (Number.isSafeInteger(runId) && runId > 0));
  const mail = useMailStatus();
  const now = new Date(useNow());
  const report = useQuery({ queryKey: reportKey(id), queryFn: ({ signal }) => fetchReport(id, signal), enabled: valid });
  const dashboard = usePeekDashboard(report.data?.dashboard_id ?? 0, report.isSuccess && runId === null);
  const message = useQuery({
    queryKey: [...reportKey(id), 'message', runId],
    queryFn:
      runId !== null
        ? valid
          ? ({ signal }) => fetchRunMessage(id, runId, signal)
          : skipToken
        : report.isSuccess && dashboard.isSuccess
          ? ({ signal }) => previewReport(bodyFromReport(report.data, dashboard.data, { recipients: [], paused: false }), signal)
          : skipToken,
  });

  const run = report.data?.runs.find((item) => item.id === runId);
  const offset = mail.data?.configured === true ? mail.data.utc_offset : '+00:00';
  let title = t('report.preview_message');
  if (report.isSuccess && runId === null) {
    title = fill(t('report.message_title'), { name: report.data.name });
  } else if (report.isSuccess && run !== undefined) {
    title = withWhen(t('report.message_arrived'), dateTimeLabel(run.started_at, now, offset), { name: report.data.name });
  }

  const failed = [report, dashboard, message].find((query) => query.isError);
  let body = <Skeleton lines={8} />;
  if (!valid) {
    body = <NotFound message={t('page.not_found')} />;
  } else if (failed !== undefined) {
    body = <ErrorState error={failed.error} onRetry={() => void failed.refetch()} />;
  } else if (message.isSuccess) {
    body = <EmailFrame html={message.data.html} title={message.data.subject} width="desktop" height={600} />;
  }
  return (
    <MessageShell backTo={valid ? reportPath(id) : REPORTS_PATH} backLabel={t('report.back_to_report')} title={title} {...(runId === null ? {} : { note: t('report.arrived_note') })}>
      {body}
    </MessageShell>
  );
}

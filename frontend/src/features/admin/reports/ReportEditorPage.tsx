import type { ReactNode } from 'react';
import { Link } from 'react-router';

import type { Me } from '../../../api/types';
import { buttonClass } from '../../../components/Button';
import { ErrorState } from '../../../components/ErrorState';
import { Skeleton } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { useMe } from '../../auth/useMe';
import { MailOff } from '../../mail/MailOff';
import { ReportEditor } from './ReportEditor';
import { REPORTS_PATH } from './reportPaths';
import { useReportEditorData } from './useReportEditorData';

function Notice({ children }: { children: ReactNode }) {
  return <div className="p-6">{children}</div>;
}

/**
 * `/settings/reports/new` (a dashboard and its filters in the link when it opened from the dashboard's menu, none
 * when it opened from the list) and `/settings/reports/:id/edit`.
 */
function ReportEditorPage({ me }: { me: Me }) {
  const data = useReportEditorData(me.id);
  switch (data.status) {
    case 'loading':
      return (
        <Notice>
          <Skeleton lines={8} />
        </Notice>
      );
    case 'error':
      return (
        <Notice>
          <ErrorState error={data.query.error} onRetry={() => void data.query.refetch()} />
        </Notice>
      );
    case 'mail-off':
      return (
        <Notice>
          <MailOff
            actions={
              <Link to={REPORTS_PATH} className={`${buttonClass()} no-underline`}>
                {t('report.back_to_list')}
              </Link>
            }
          />
        </Notice>
      );
    case 'ready':
      return <ReportEditor key={`${String(data.editingId)}-${String(data.initial.dashboardId)}`} {...data} me={me} />;
  }
}

/** The route's element: the signed-in admin, then the page. */
export function ReportEditorRoute() {
  const me = useMe();
  return me.isSuccess ? <ReportEditorPage me={me.data} /> : <Skeleton lines={8} />;
}

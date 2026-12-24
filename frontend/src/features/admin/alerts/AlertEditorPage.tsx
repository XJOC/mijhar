import { Link } from 'react-router';

import type { Me } from '../../../api/types';
import { buttonClass } from '../../../components/Button';
import { ErrorState, NotFound } from '../../../components/ErrorState';
import { Skeleton } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { useMe } from '../../auth/useMe';
import { MailOff } from '../../mail/MailOff';
import { AlertEditor } from './AlertEditor';
import { useEditorData } from './useEditorData';

/**
 * `/settings/alerts/new` (a card and its dashboard's filters in the link when it opened from the bell, none when it
 * opened from the list) and `/settings/alerts/:id/edit`. It says plainly when mail is off, or the card is gone or takes
 * no alert, before the editor itself draws.
 */
function AlertEditorPage({ me }: { me: Me }) {
  const data = useEditorData(me.id);
  switch (data.status) {
    case 'loading':
      return <Skeleton lines={8} />;
    case 'error':
      return <ErrorState error={data.query.error} onRetry={() => void data.query.refetch()} />;
    case 'mail-off':
      return (
        <MailOff
          actions={
            <Link to="/settings/alerts" className={`${buttonClass()} no-underline`}>
              {t('alert.back_to_list')}
            </Link>
          }
        />
      );
    case 'missing':
      return <NotFound message={t(data.reason)} />;
    case 'ready':
      return (
        <AlertEditor
          key={data.key}
          initial={data.initial}
          initialCardId={data.initialCardId}
          editingId={data.editingId}
          fixedCard={data.fixedCard}
          dashboards={data.dashboards}
          index={data.index}
          views={data.views}
          users={data.users}
          me={me}
          offset={data.offset}
        />
      );
  }
}

/** The route's element: the signed-in admin, then the page. */
export function AlertEditorRoute() {
  const me = useMe();
  return me.isSuccess ? <AlertEditorPage me={me.data} /> : <Skeleton lines={8} />;
}

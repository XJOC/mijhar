import { useQueryClient } from '@tanstack/react-query';
import { Activity, useEffect, useState, useSyncExternalStore } from 'react';

import { isUnauthenticated } from '../../api/errors';
import { accessDenied, accessKey, subscribeAccess } from '../../api/session';
import { AppLayout } from '../../components/AppLayout';
import { buttonClass } from '../../components/Button';
import { ErrorState, RECOVERY_ACTION } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { ME_QUERY_KEY, useMe, watchReturn } from './useMe';

export function AuthGuard() {
  const client = useQueryClient();
  const me = useMe(true);
  const { refetch } = me;
  const denied = useSyncExternalStore(subscribeAccess, accessDenied, accessDenied);
  const [away, setAway] = useState(false);

  useEffect(() => watchReturn(
    () => {
      setAway(true);
      // A check started before leaving cannot attest to the returning session.
      void client.cancelQueries({ queryKey: ME_QUERY_KEY, exact: true });
    },
    () => {
      void refetch({ cancelRefetch: false });
      setAway(false);
    },
  ), [client, refetch]);

  if (denied) {
    return (
      <main className="px-6 pt-4.5">
        <p role="alert" className="mb-3">{t('errors.forbidden')}</p>
        <a href="/" className={`${buttonClass()} ${RECOVERY_ACTION}`}>{t('action.home')}</a>
      </main>
    );
  }
  const checking = away || me.fetchStatus !== 'idle';
  const showError = me.isError && !isUnauthenticated(me.error);
  return (
    <>
      {me.isSuccess && (
        <Activity mode={checking ? 'hidden' : 'visible'} key={accessKey(me.data)}>
          <AppLayout user={me.data} />
        </Activity>
      )}
      {(!me.isSuccess || checking) && (
        <main className="px-6 pt-4.5">
          {showError && !checking ? <ErrorState error={me.error} onRetry={() => void refetch()} /> : <Skeleton />}
        </main>
      )}
    </>
  );
}

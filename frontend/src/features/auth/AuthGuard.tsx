import { Navigate } from 'react-router';

import { isUnauthenticated } from '../../api/errors';
import { AppLayout } from '../../components/AppLayout';
import { ErrorState } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { useMe } from './useMe';

/**
 * Everything except /login sits behind this: no session means a trip to the
 * login page. It hands the user to the layout directly, so nothing below has
 * to deal with a user that might not be loaded. QueryView is not used because
 * the user is never "empty" and a 401 is not an error to show.
 */
export function AuthGuard() {
  const me = useMe();

  if (me.isSuccess) {
    return <AppLayout user={me.data} />;
  }
  if (me.isError && isUnauthenticated(me.error)) {
    return <Navigate to="/login" replace />;
  }
  return (
    <main className="p-6">
      {me.isError ? <ErrorState error={me.error} onRetry={() => void me.refetch()} /> : <Skeleton />}
    </main>
  );
}

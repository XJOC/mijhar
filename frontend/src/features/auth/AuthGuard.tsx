import { isUnauthenticated } from '../../api/errors';
import { AppLayout } from '../../components/AppLayout';
import { ErrorState } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { useMe } from './useMe';

/**
 * Everything except /login sits behind this. It hands the user to the layout
 * directly, so nothing below has to deal with a user that might not be
 * loaded. QueryView is not used because the user is never "empty" and a 401
 * is not an error to show: the query client already sends it to /login.
 */
export function AuthGuard() {
  const me = useMe();

  if (me.isSuccess) {
    return <AppLayout user={me.data} />;
  }
  const showError = me.isError && !isUnauthenticated(me.error);
  return (
    <main className="px-6 pt-4.5">
      {showError ? <ErrorState error={me.error} onRetry={() => void me.refetch()} /> : <Skeleton />}
    </main>
  );
}

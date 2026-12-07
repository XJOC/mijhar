import { Navigate, Outlet } from 'react-router';

import { isUnauthenticated } from '../../api/errors';
import { QueryView } from '../../components/QueryView';
import { useMe } from './useMe';

/** Everything except /login sits behind this: no session means a trip to the login page. */
export function AuthGuard() {
  const me = useMe();

  if (me.isError && isUnauthenticated(me.error)) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="p-6">
      <QueryView query={me}>{() => <Outlet />}</QueryView>
    </div>
  );
}

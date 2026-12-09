import { Navigate, useLocation, useParams, type Params } from 'react-router';

/**
 * An old address that now lives elsewhere. It replaces the history entry, so
 * "back" does not land on the old address again, and keeps the query string
 * (a tab, a filter) and the hash.
 */
export function Redirect({ to }: { to: (params: Params) => string }) {
  const params = useParams();
  const { search, hash } = useLocation();
  return <Navigate to={`${to(params)}${search}${hash}`} replace />;
}

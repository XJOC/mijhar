import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';

import { fetchPublicDashboard, publicDashboardKey } from '../../api/publicLinks';
import { PublicContent } from './PublicContent';
import { isDeadLink } from './publicErrors';
import { DeadLink, PublicError, PublicSkeleton } from './PublicStates';
import { PublicShell } from './PublicShell';

/** `/p/:token`: the dashboard a link opens, for anyone who has it. It is outside the sign-in guard and reads no session. */
export function PublicPage() {
  const { token = '' } = useParams();
  const page = useQuery({
    queryKey: publicDashboardKey(token),
    queryFn: ({ signal }) => fetchPublicDashboard(token, signal),
  });

  let body = <PublicSkeleton />;
  if (page.isError) {
    body = isDeadLink(page.error) ? <DeadLink /> : <PublicError onRetry={() => void page.refetch()} />;
  } else if (page.isSuccess) {
    body = <PublicContent token={token} dashboard={page.data} />;
  }
  return <PublicShell>{body}</PublicShell>;
}

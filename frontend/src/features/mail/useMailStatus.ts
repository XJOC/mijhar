import { useQuery } from '@tanstack/react-query';

import { fetchMailStatus, MAIL_KEY } from '../../api/alerts';

/** Whether this server can send mail, and from where. Alerts and reports ask the same question. */
export function useMailStatus() {
  return useQuery({
    queryKey: MAIL_KEY,
    queryFn: ({ signal }) => fetchMailStatus(signal),
  });
}

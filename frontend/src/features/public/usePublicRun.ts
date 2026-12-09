import { useQuery } from '@tanstack/react-query';

import { runPublicWidget } from '../../api/publicLinks';

/**
 * One cache entry per link and card. There is no filter in the key: the link's
 * saved filters are the only ones a public run uses.
 */
export function publicRunKey(token: string, widgetId: number) {
  return ['public', token, 'widgets', widgetId, 'run'] as const;
}

export function usePublicRun(token: string, widgetId: number) {
  return useQuery({
    queryKey: publicRunKey(token, widgetId),
    queryFn: ({ signal }) => runPublicWidget(token, widgetId, signal),
  });
}

import { useMutation, useQueryClient } from '@tanstack/react-query';

import { ALERTS_KEY, checkAlert, createAlert, deleteAlert, updateAlert, type AlertBody } from '../../../api/alerts';

/**
 * Every change to an alert refetches what shows it: the lists and the details, and the dashboards, whose cards
 * carry the bell's counts. The mutation stays pending until that refetch is done, so nothing flashes the old state.
 */
function useRefresh() {
  const queryClient = useQueryClient();
  return () => Promise.all([queryClient.invalidateQueries({ queryKey: ALERTS_KEY }), queryClient.invalidateQueries({ queryKey: ['dashboards'] })]);
}

/** `onRemoved` runs before the refetch, so the screen leaves the deleted alert instead of asking for it again and getting a 404. */
export function useAlertActions(onRemoved?: () => void) {
  const refresh = useRefresh();
  return {
    create: useMutation({ mutationFn: (body: AlertBody) => createAlert(body), onSuccess: refresh }),
    update: useMutation({ mutationFn: ({ id, body }: { id: number; body: AlertBody }) => updateAlert(id, body), onSuccess: refresh }),
    remove: useMutation({
      mutationFn: (id: number) => deleteAlert(id),
      onSuccess: () => {
        onRemoved?.();
        return refresh();
      },
    }),
    check: useMutation({ mutationFn: (id: number) => checkAlert(id), onSuccess: refresh }),
  };
}

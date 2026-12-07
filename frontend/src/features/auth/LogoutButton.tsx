import { useMutation, useQueryClient } from '@tanstack/react-query';

import { apiSend } from '../../api/client';
import { errorMessage } from '../../api/errors';
import { endSession } from '../../api/session';
import { t } from '../../i18n';

export function LogoutButton() {
  const queryClient = useQueryClient();

  // A 401 here (the session already expired) ends the session in the query client.
  const logout = useMutation({
    mutationFn: () => apiSend<never>('POST', '/auth/logout'),
    onSuccess: () => endSession(queryClient),
  });

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={() => logout.mutate()}
        disabled={logout.isPending}
        className="rounded border border-seam bg-panel px-3 py-1 text-control disabled:opacity-60"
      >
        {t('auth.logout')}
      </button>
      {logout.isError && (
        <span role="alert" className="text-control text-down">
          {errorMessage(logout.error)}
        </span>
      )}
    </div>
  );
}

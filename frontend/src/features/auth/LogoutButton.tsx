import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';

import { apiSend } from '../../api/client';
import { errorMessage, isUnauthenticated } from '../../api/errors';
import { t } from '../../i18n';

export function LogoutButton() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const leave = () => {
    // Cached answers belong to the user who just left; the next one must not see them.
    queryClient.clear();
    void navigate('/login', { replace: true });
  };

  const logout = useMutation({
    mutationFn: () => apiSend<never>('POST', '/auth/logout'),
    onSuccess: leave,
    onError: (error) => {
      // An expired session is already logged out.
      if (isUnauthenticated(error)) {
        leave();
      }
    },
  });

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={() => logout.mutate()}
        disabled={logout.isPending}
        className="rounded border border-border bg-surface-raised px-3 py-1 text-sm disabled:opacity-60"
      >
        {t('auth.logout')}
      </button>
      {logout.isError && (
        <span role="alert" className="text-sm text-negative">
          {errorMessage(logout.error)}
        </span>
      )}
    </div>
  );
}

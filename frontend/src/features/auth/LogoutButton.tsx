import { useMutation, useQueryClient } from '@tanstack/react-query';

import { apiSend } from '../../api/client';
import { errorMessage } from '../../api/errors';
import { endSession } from '../../api/session';
import { Icon } from '../../components/icons';
import { popoverItemClass } from '../../components/Popover';
import { t } from '../../i18n';

export function LogoutButton() {
  const queryClient = useQueryClient();

  // A 401 here (the session already expired) ends the session in the query client.
  const logout = useMutation({
    mutationFn: () => apiSend<never>('POST', '/auth/logout'),
    onSuccess: () => endSession(queryClient),
  });

  return (
    <>
      <button type="button" onClick={() => logout.mutate()} disabled={logout.isPending} className={popoverItemClass}>
        <Icon name="logout" />
        {t('auth.logout')}
      </button>
      {logout.isError && (
        <p role="alert" className="px-2.5 py-1 text-label text-down">
          {errorMessage(logout.error)}
        </p>
      )}
    </>
  );
}

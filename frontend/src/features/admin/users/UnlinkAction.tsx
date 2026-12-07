import { apiSend } from '../../../api/client';
import type { User } from '../../../api/types';
import { Button } from '../../../components/Button';
import { ConfirmAction } from '../../../components/ConfirmAction';
import { t } from '../../../i18n';
import { adminKeys, useAdminMutation } from '../adminQueries';

interface UnlinkActionProps {
  userId: number;
  /** Only a linked user has a sign-in account to free. */
  isLinked: boolean;
  /** The server refuses to unlink the signed-in admin, who would have no sure way back in. */
  isSelf: boolean;
}

/** Frees the user's sign-in account so the next sign-in links a new one. */
export function UnlinkAction({ userId, isLinked, isSelf }: UnlinkActionProps) {
  const unlink = useAdminMutation(
    () => apiSend<User>('POST', `/admin/users/${String(userId)}/unlink`),
    [adminKeys.users],
  );

  // The refreshed list marks the user unlinked, which hides the button; the
  // success line stays so the admin sees what happened.
  if (unlink.isSuccess) {
    return <span className="text-label-small text-up">{t('users.unlinked')}</span>;
  }
  if (!isLinked) {
    return null;
  }
  if (isSelf) {
    return (
      <Button variant="danger" disabled title={t('users.unlink_self_locked')}>
        {t('users.unlink')}
      </Button>
    );
  }
  // The question is long; a capped width keeps it from squeezing the other columns.
  return (
    <div className="max-w-xs">
      <ConfirmAction
        label={t('users.unlink')}
        question={t('users.unlink_question')}
        confirmLabel={t('users.unlink_confirm')}
        pending={unlink.isPending}
        error={unlink.error}
        onConfirm={() => unlink.mutate(undefined)}
      />
    </div>
  );
}

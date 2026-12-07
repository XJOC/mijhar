import { apiSend } from '../../../api/client';
import type { User } from '../../../api/types';
import { Button } from '../../../components/Button';
import { ConfirmAction } from '../../../components/ConfirmAction';
import { t } from '../../../i18n';
import { adminKeys, useAdminMutation } from '../adminQueries';

interface UnlinkActionProps {
  userId: number;
  /** The server refuses to unlink the signed-in admin, who would have no sure way back in. */
  isSelf: boolean;
}

/**
 * Frees the user's sign-in account so the next sign-in links a new one.
 * The user list does not say who is linked, so this shows on every row.
 */
export function UnlinkAction({ userId, isSelf }: UnlinkActionProps) {
  const unlink = useAdminMutation(
    () => apiSend<User>('POST', `/admin/users/${String(userId)}/unlink`),
    [adminKeys.users],
  );

  if (isSelf) {
    return (
      <Button variant="danger" disabled title={t('users.unlink_self_locked')}>
        {t('users.unlink')}
      </Button>
    );
  }
  // The question is long; a capped width keeps it from squeezing the other columns.
  return (
    <div className="flex max-w-xs flex-col items-start gap-1">
      <ConfirmAction
        // The row stays after a successful unlink; a new key closes the question.
        key={unlink.isSuccess ? unlink.submittedAt : 0}
        label={t('users.unlink')}
        question={t('users.unlink_question')}
        confirmLabel={t('users.unlink_confirm')}
        pending={unlink.isPending}
        error={unlink.error}
        onConfirm={() => unlink.mutate(undefined)}
      />
      {unlink.isSuccess && <span className="text-xs text-positive">{t('users.unlinked')}</span>}
    </div>
  );
}

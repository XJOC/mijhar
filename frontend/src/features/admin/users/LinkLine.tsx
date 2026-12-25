import { useRef } from 'react';

import { apiSend } from '../../../api/client';
import type { User } from '../../../api/types';
import { ConfirmAction } from '../../../components/ConfirmAction';
import { t } from '../../../i18n';
import { adminKeys, useAdminMutation } from '../adminQueries';
import { Locked, SettingLine } from '../SettingLine';

interface LinkLineProps {
  /** Only a linked person has a sign-in account to free. */
  user: User;
  /** The server refuses to unlink the signed-in admin, who would have no sure way back in. */
  isSelf: boolean;
}

/** The sign-in account they are linked to, and the way to free it so the next sign-in links a new one. */
export function LinkLine({ user, isSelf }: LinkLineProps) {
  const state = useRef<HTMLSpanElement>(null);
  const unlink = useAdminMutation(() => apiSend<User>('POST', `/admin/users/${String(user.id)}/unlink`), [adminKeys.users]);
  if (!user.is_linked && !unlink.isSuccess) {
    return null;
  }
  return (
    <SettingLine label={t('users.sign_in')}>
      {/* The refreshed list says they are unlinked, which would take the line away; it stays to say what happened. */}
      <span ref={state} role="status" tabIndex={-1} className={unlink.isSuccess ? 'text-up' : ''}>
        {t(unlink.isSuccess ? 'users.unlinked' : 'users.linked')}
      </span>
      {isSelf && <Locked>{t('users.unlink_self_locked')}</Locked>}
      {!isSelf && !unlink.isSuccess && (
        <ConfirmAction
          label={t('users.unlink')}
          question={t('users.unlink_question')}
          confirmLabel={t('users.unlink_confirm')}
          pending={unlink.isPending}
          error={unlink.error}
          // The question goes with its answer, so the focus moves to what happened.
          onConfirm={() => unlink.mutate(undefined, { onSuccess: () => state.current?.focus() })}
        />
      )}
    </SettingLine>
  );
}

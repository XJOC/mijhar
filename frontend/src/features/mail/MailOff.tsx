import type { ReactNode } from 'react';

import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { StateNote } from './StateNote';

/**
 * "البريد غير مُعدّ في هذه النسخة." The instance sends through the organization's own mail server, and whoever
 * installed Mijhar sets it up as the install guide says. It names no setting (the Editor-Only SQL Rule).
 */
export function MailOff({ actions = null }: { actions?: ReactNode }) {
  return (
    <StateNote title={t('mail.off_title')} glyph={<Icon name="info" className="text-muted" />} actions={actions}>
      <p>{t('mail.off_text')}</p>
      <p>{t('mail.off_how')}</p>
    </StateNote>
  );
}

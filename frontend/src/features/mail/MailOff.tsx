import type { ReactNode } from 'react';

import { Icon } from '../../components/icons';
import { t } from '../../i18n';

/**
 * "البريد غير مُعدّ في هذه النسخة." The instance sends through the organization's own mail server, and whoever
 * installed Mijhar sets it up as the install guide says. It names no setting (the Editor-Only SQL Rule).
 */
export function MailOff({ actions = null }: { actions?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2.5 rounded-md border border-seam bg-panel px-7 py-6">
      <h2 className="flex items-center gap-2 text-title font-semibold">
        <Icon name="info" className="text-muted" />
        {t('mail.off_title')}
      </h2>
      <div className="flex max-w-[60ch] flex-col gap-1.5 text-control text-ink-2 text-pretty">
        <p>{t('mail.off_text')}</p>
        <p>{t('mail.off_how')}</p>
      </div>
      {actions !== null && <div className="mt-1 flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

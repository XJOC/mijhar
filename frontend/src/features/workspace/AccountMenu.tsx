import { Link } from 'react-router';

import type { Me } from '../../api/types';
import { Icon } from '../../components/icons';
import { Popover, popoverItemClass } from '../../components/Popover';
import { t } from '../../i18n';
import { LogoutButton } from '../auth/LogoutButton';
import { LanguageSwitch } from './LanguageSwitch';
import { initialOf } from './initial';
import { ThemeChoice } from './ThemeChoice';

/** The avatar: who is signed in, the theme, the language and the way out. It is the only place for personal settings. */
export function AccountMenu({ user }: { user: Me }) {
  return (
    <Popover
      label={t('workspace.account')}
      align="end"
      triggerClassName="grid size-control place-items-center rounded-full border border-seam bg-panel-2 text-control font-semibold transition-colors duration-150 ease-standard hover:border-seam-strong max-phone:size-10"
      trigger={<span aria-hidden="true">{initialOf(user.name, user.email)}</span>}
    >
      {close => (
        <div className="max-h-[calc(100dvh-var(--spacing-topbar)-1.5rem)] w-70 max-w-[calc(100vw-2rem)] overflow-y-auto">
          <div className="flex flex-col px-2.5 pt-1.5 pb-2">
            <span className="truncate text-control font-medium">{user.name}</span>
            <span dir="ltr" className="truncate text-start text-label text-muted">
              {user.email}
            </span>
            <span className="truncate text-label-small text-muted">{user.role === 'admin' ? t('role.admin') : user.role_name}</span>
          </div>
          <div className="mb-1 border-t border-seam" />
          <Link to="/assistant" onClick={close} className={`${popoverItemClass} h-auto! min-h-control py-1.5 max-phone:min-h-11`}>
            <Icon name="link" className="shrink-0" />
            {t('assistant.link')}
          </Link>
          <div className="my-1 border-t border-seam" />
          <ThemeChoice />
          <LanguageSwitch />
          <div className="my-1 border-t border-seam" />
          <LogoutButton />
        </div>
      )}
    </Popover>
  );
}

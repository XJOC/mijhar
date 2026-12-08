import type { Me } from '../../api/types';
import { Popover } from '../../components/Popover';
import { t } from '../../i18n';
import { LogoutButton } from '../auth/LogoutButton';
import { LanguageSwitch } from './LanguageSwitch';
import { initialOf } from './initial';

/** The avatar, opening who is signed in and the way out. */
export function AccountMenu({ user }: { user: Me }) {
  return (
    <Popover
      label={t('workspace.account')}
      align="end"
      triggerClassName="grid size-7 place-items-center rounded-full border border-seam bg-panel-2 text-label font-semibold"
      trigger={<span aria-hidden="true">{initialOf(user.name, user.email)}</span>}
    >
      {() => (
        <>
          <div className="flex flex-col px-2.5 pt-1.5 pb-2">
            <span className="truncate text-control font-medium">{user.name}</span>
            <span dir="ltr" className="truncate text-start text-label text-muted">
              {user.email}
            </span>
          </div>
          <div className="mb-1 border-t border-seam" />
          <LanguageSwitch />
          <div className="my-1 border-t border-seam" />
          <LogoutButton />
        </>
      )}
    </Popover>
  );
}

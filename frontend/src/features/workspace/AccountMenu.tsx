import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router';

import type { Me } from '../../api/types';
import { ChunkFailed } from '../../components/ChunkFailed';
import { Icon } from '../../components/icons';
import { MENU_ROW } from '../../components/menu';
import { Popover } from '../../components/Popover';
import { t } from '../../i18n';
import { LogoutButton } from '../auth/LogoutButton';
import { PasswordMenuItem } from '../auth/PasswordMenuItem';
import { ErrorBoundary } from '../dashboards/ErrorBoundary';
import { LanguageSwitch } from './LanguageSwitch';
import { initialOf } from './initial';
import { ThemeChoice } from './ThemeChoice';

const OwnPasswordDialog = lazy(() => import('../auth/OwnPasswordDialog').then((module) => ({ default: module.OwnPasswordDialog })));

/** The avatar: who is signed in, the theme, the language and the way out. It is the only place for personal settings. */
export function AccountMenu({ user }: { user: Me }) {
  const [changing, setChanging] = useState(false);
  const dismiss = () => setChanging(false);
  return (
    <>
      <Popover
        label={t('workspace.account')}
        align="end"
        returnFocus
        triggerClassName="grid size-control place-items-center rounded-full border border-seam bg-panel-2 text-control font-semibold transition-colors duration-150 ease-standard hover:border-seam-strong"
        trigger={<span aria-hidden="true">{initialOf(user.name, user.email)}</span>}
      >
        {close => (
          <div className="max-h-[calc(100dvh-var(--spacing-topbar)-1.5rem)] w-70 max-w-[calc(100vw-2rem)] overflow-y-auto">
            <div className="flex flex-col px-3 pt-1.5 pb-2">
              <span className="truncate text-control font-medium">{user.name}</span>
              <span className="truncate text-label text-muted">
                <bdi dir="ltr">{user.email}</bdi>
              </span>
              <span className="truncate text-label-small text-muted">{user.role === 'admin' ? t('role.admin') : user.role_name}</span>
            </div>
            <div className="mb-1 border-t border-seam" />
            <Link to="/assistant" onClick={close} className={MENU_ROW}>
              <Icon name="link" />
              {t('assistant.link')}
            </Link>
            <div className="my-1 border-t border-seam" />
            <ThemeChoice />
            <LanguageSwitch />
            <div className="my-1 border-t border-seam" />
            <PasswordMenuItem
              user={user}
              onOpen={() => {
                close();
                setChanging(true);
              }}
            />
            <LogoutButton />
          </div>
        )}
      </Popover>
      {changing && (
        <ErrorBoundary fallback={() => <ChunkFailed message="create.load_failed" onClose={dismiss} />}>
          <Suspense fallback={null}>
            <OwnPasswordDialog onClose={dismiss} />
          </Suspense>
        </ErrorBoundary>
      )}
    </>
  );
}

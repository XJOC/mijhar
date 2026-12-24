import type { Ref } from 'react';
import { Link, useLocation } from 'react-router';

import type { Me } from '../../api/types';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { NewButton } from '../create/NewButton';
import { Search } from '../find/Search';
import { AccountMenu } from './AccountMenu';
import { BrandMark } from './BrandMark';
import { isSettingsPath } from './settingsPages';

interface TopBarProps {
  user: Me;
  menuId: string;
  menuOpen: boolean;
  onMenu: () => void;
  menuButtonRef: Ref<HTMLButtonElement>;
}

/** "الإعدادات" beside the account, for admins; it keeps the wash on every settings page. */
function SettingsButton() {
  const { pathname } = useLocation();
  return (
    <Link
      to="/settings/identity"
      aria-label={t('nav.settings')}
      title={t('nav.settings')}
      aria-current={isSettingsPath(pathname) ? 'true' : undefined}
      className="grid size-control place-items-center rounded-sm text-ink-2 transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink aria-[current=true]:bg-accent-wash aria-[current=true]:text-ink max-phone:size-11"
    >
      <Icon name="settings" size={20} />
    </Link>
  );
}

/**
 * The brand, the search in the middle, then "جديد", the settings and the
 * account menu. At 760px and below it also opens the drawer, and the search is
 * an icon.
 */
export function TopBar({ user, menuId, menuOpen, onMenu, menuButtonRef }: TopBarProps) {
  const admin = user.role === 'admin';
  // Beside an administrator's five buttons a small phone would cut the name to a letter. The logo before it stands alone there.
  const brand = admin ? 'max-[360px]:[&>a_*+span]:hidden' : '';
  return (
    <header className={`${brand} col-span-full flex items-center gap-3 border-b border-seam bg-panel ps-3 pe-4 max-phone:sticky max-phone:top-0 max-phone:z-10 max-phone:min-h-13 max-phone:gap-1 max-phone:ps-1.5 max-phone:pe-2.5 max-phone:[&>button]:min-w-11 max-phone:[&>button]:min-h-11 max-phone:[&>a]:min-w-11 max-phone:[&>a]:min-h-11 max-[320px]:grid max-[320px]:grid-cols-[auto_minmax(0,1fr)_auto] max-[320px]:py-1`}>
      <button
        ref={menuButtonRef}
        type="button"
        aria-label={t('workspace.menu')}
        aria-expanded={menuOpen}
        aria-controls={menuId}
        onClick={onMenu}
        className="hidden size-11 place-items-center rounded-sm text-ink-2 hover:bg-panel-2 max-phone:grid"
      >
        <Icon name="menu" />
      </button>
      <BrandMark />
      <Search />
      <div className="flex items-center gap-1.5 max-phone:shrink-0 max-phone:[&>div>button]:size-11 max-[320px]:col-span-full max-[320px]:justify-end">
        <NewButton />
        {admin && <SettingsButton />}
        <AccountMenu user={user} />
      </div>
    </header>
  );
}

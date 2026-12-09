import type { Ref } from 'react';

import type { Me } from '../../api/types';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { AccountMenu } from './AccountMenu';
import { BrandMark } from './BrandMark';

interface TopBarProps {
  user: Me;
  menuId: string;
  menuOpen: boolean;
  onMenu: () => void;
  menuButtonRef: Ref<HTMLButtonElement>;
}

/**
 * The brand and the account menu. The place between them is kept for search
 * and "جديد", which come later. At 760px and below it also opens the drawer.
 */
export function TopBar({ user, menuId, menuOpen, onMenu, menuButtonRef }: TopBarProps) {
  return (
    <header className="col-span-full flex items-center gap-3 border-b border-seam bg-bg ps-3 pe-4 max-phone:sticky max-phone:top-0 max-phone:z-10 max-phone:h-13 max-phone:gap-1 max-phone:ps-1.5 max-phone:pe-2.5">
      <button
        ref={menuButtonRef}
        type="button"
        aria-label={t('workspace.menu')}
        aria-expanded={menuOpen}
        aria-controls={menuId}
        onClick={onMenu}
        className="hidden size-10 place-items-center rounded-sm text-ink-2 hover:bg-panel-2 max-phone:grid"
      >
        <Icon name="menu" />
      </button>
      <BrandMark />
      <div className="ms-auto flex items-center gap-1.5">
        <AccountMenu user={user} />
      </div>
    </header>
  );
}

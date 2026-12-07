import type { Ref } from 'react';

import type { Me } from '../../api/types';
import { Icon } from '../../components/icons';
import { ThemeToggle } from '../../components/ThemeToggle';
import { t } from '../../i18n';
import { AccountMenu } from './AccountMenu';
import { BrandMark } from './BrandMark';
import { ProjectSwitcher } from './ProjectSwitcher';
import type { CurrentProject } from './useCurrentProject';

interface TopBarProps {
  user: Me;
  current: CurrentProject;
  menuId: string;
  menuOpen: boolean;
  onMenu: () => void;
  menuButtonRef: Ref<HTMLButtonElement>;
}

/** Brand, project, theme and account. Below 760px it also opens the tree as a drawer. */
export function TopBar({ user, current, menuId, menuOpen, onMenu, menuButtonRef }: TopBarProps) {
  const projects = current.tree.data?.projects ?? [];
  return (
    <header className="col-span-full flex items-center gap-3 border-b border-seam bg-bg ps-3 pe-4 max-phone:sticky max-phone:top-0 max-phone:z-10 max-phone:h-13 max-phone:gap-1 max-phone:ps-1.5 max-phone:pe-2.5">
      <button
        ref={menuButtonRef}
        type="button"
        aria-label={t('workspace.menu')}
        aria-expanded={menuOpen}
        aria-controls={menuId}
        onClick={onMenu}
        className="hidden size-8 place-items-center rounded-sm text-ink-2 hover:bg-panel-2 max-phone:grid"
      >
        <Icon name="menu" />
      </button>
      <BrandMark />
      {current.project !== null && (
        <ProjectSwitcher projects={projects} current={current.project} onChoose={current.choose} />
      )}
      <div className="ms-auto flex items-center gap-1.5">
        <ThemeToggle />
        <AccountMenu user={user} />
      </div>
    </header>
  );
}

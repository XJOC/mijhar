import type { ReactNode } from 'react';

import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { BrandMark } from './BrandMark';

interface DrawerProps {
  id: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Above 760px this draws nothing of its own: the sidebar is a cell of the
 * layout's grid. At 760px and below it is the drawer at inline-start (up to
 * 320px or 88vw): the brand and a close button, then the sidebar. Closed, it
 * is hidden from focus.
 */
export function Drawer({ id, open, onClose, children }: DrawerProps) {
  // Opening shows it at once, so focus can enter; closing hides it only after it has slid away.
  const position = open
    ? 'max-phone:visible max-phone:translate-x-0 max-phone:[transition:translate_240ms_var(--ease-standard)]'
    : 'max-phone:invisible max-phone:translate-x-full rtl:max-phone:translate-x-full ltr:max-phone:-translate-x-full max-phone:[transition:translate_240ms_var(--ease-standard),visibility_0s_linear_240ms]';
  return (
    <div
      id={id}
      className={`phone:contents max-phone:fixed max-phone:start-0 max-phone:top-0 max-phone:z-20 max-phone:flex max-phone:w-[min(320px,88vw)] max-phone:flex-col max-phone:border-e max-phone:border-seam-strong max-phone:bg-bg max-phone:bottom-0 ${position}`}
    >
      <div className="hidden h-14 shrink-0 items-center justify-between ps-3.5 pe-2 max-phone:flex">
        <BrandMark />
        <button type="button" aria-label={t('workspace.close_menu')} onClick={onClose} className="grid size-10 place-items-center rounded-sm text-ink-2 hover:bg-panel-2">
          <Icon name="close" />
        </button>
      </div>
      {children}
    </div>
  );
}

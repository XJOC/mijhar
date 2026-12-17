import type { KeyboardEvent } from 'react';

import { t } from '../../../i18n';
import { nextTabIndex } from '../../dashboards/tabs';
import type { TreeView } from './treeRows';

const VIEWS = ['granted', 'all'] as const;

/** "ما يمنحه | كل المجلدات": which folders the tree shows. */
export function ViewSwitch({ view, onView }: { view: TreeView; onView: (view: TreeView) => void }) {
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    const next = nextTabIndex(event.key, VIEWS.indexOf(view), VIEWS.length, rtl);
    const chosen = next === null ? undefined : VIEWS[next];
    if (next !== null && chosen !== undefined) {
      event.preventDefault();
      onView(chosen);
      event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
    }
  }

  return (
    <div role="radiogroup" aria-label={t('roles.view_label')} onKeyDown={onKeyDown} className="inline-flex gap-0.5 rounded-md border border-seam bg-panel p-0.75 @max-[260px]:w-full @max-[260px]:flex-col">
      {VIEWS.map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={option === view}
          tabIndex={option === view ? 0 : -1}
          onClick={() => onView(option)}
          className="min-h-option whitespace-nowrap rounded-sm px-2.75 text-label text-muted transition-colors duration-150 ease-standard hover:text-ink aria-checked:bg-panel-2 aria-checked:font-medium aria-checked:text-ink aria-checked:shadow-[inset_0_0_0_1px_var(--color-seam-strong)] max-phone:min-h-11 @max-[260px]:whitespace-normal"
        >
          {t(option === 'granted' ? 'roles.view_granted' : 'roles.view_all')}
        </button>
      ))}
    </div>
  );
}

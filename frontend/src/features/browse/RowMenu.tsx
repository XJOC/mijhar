import type { ReactNode } from 'react';

import { Popover, popoverItemClass } from '../../components/Popover';
import { Icon, type IconName } from '../../components/icons';

export interface MenuItem {
  label: string;
  icon?: IconName;
  danger?: boolean;
  disabled?: boolean;
  run: () => void;
}

/** One group of a menu; a seam sits between groups. */
export type MenuGroup = readonly MenuItem[];

const TRIGGER =
  'grid size-6.5 place-items-center rounded-sm text-muted transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink aria-expanded:bg-panel-2 aria-expanded:text-ink max-phone:size-10';

/**
 * The "…" menu of a tile, a folder heading or a dashboard's title row: a panel
 * of actions on the raised surface, a bottom sheet on phones. Its trigger sits
 * above the stretched link of the tile it belongs to.
 */
export function RowMenu({
  label,
  groups,
  className = '',
  leading,
}: {
  label: string;
  groups: readonly MenuGroup[];
  className?: string;
  /** Rows of their own above the groups, for an item that holds more than a label. Drawn only while the menu is open. */
  leading?: ((close: () => void) => ReactNode) | undefined;
}) {
  return (
    <Popover label={label} trigger={<Icon name="more" size={16} />} triggerClassName={TRIGGER} align="end" sheet className={`z-10 ${className}`}>
      {(close) => (
        <div role="menu" aria-label={label}>
          {leading !== undefined && <div className="mb-1 border-b border-seam pb-1">{leading(close)}</div>}
          {groups.map((group, index) => (
            <div key={index} className={index > 0 ? 'mt-1 border-t border-seam pt-1' : ''}>
              {group.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  disabled={item.disabled === true}
                  onClick={() => {
                    close();
                    item.run();
                  }}
                  className={`${popoverItemClass} max-phone:h-11 ${item.danger === true ? 'text-down hover:text-down' : ''}`}
                >
                  {item.icon !== undefined && <Icon name={item.icon} />}
                  {item.label}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </Popover>
  );
}

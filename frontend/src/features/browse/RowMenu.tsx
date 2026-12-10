import type { ReactNode } from 'react';

import { Popover, popoverItemClass } from '../../components/Popover';
import { Icon, type IconName } from '../../components/icons';

export interface MenuItem {
  label: string;
  icon?: IconName;
  danger?: boolean;
  disabled?: boolean;
  /** Why what the admin set up holds this action: the item shows a lock and the sentence, and does nothing. */
  lockedBy?: string | undefined;
  run: () => void;
}

/** One group of a menu; a seam sits between groups. */
export type MenuGroup = readonly MenuItem[];

const TRIGGER =
  'grid size-tool place-items-center rounded-sm text-muted transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink aria-expanded:bg-panel-2 aria-expanded:text-ink max-phone:size-10';

const ITEM = `${popoverItemClass} max-phone:h-11`;

/** One action of a menu, or the same action locked with its sentence under its name. */
export function MenuRow({ item, close }: { item: MenuItem; close: () => void }) {
  if (item.lockedBy !== undefined) {
    return (
      <button type="button" role="menuitem" aria-disabled="true" className="flex w-full max-w-70 items-start gap-2 rounded-sm px-2.5 py-1.5 text-start text-control text-muted">
        <Icon name="lock" className="mt-1" />
        <span>
          {item.label}
          <small className="block text-label-small text-pretty">{item.lockedBy}</small>
        </span>
      </button>
    );
  }
  return (
    <button
      type="button"
      role="menuitem"
      disabled={item.disabled === true}
      onClick={() => {
        close();
        item.run();
      }}
      className={`${ITEM} ${item.danger === true ? 'text-down hover:text-down' : ''}`}
    >
      {item.icon !== undefined && <Icon name={item.icon} />}
      {item.label}
    </button>
  );
}

/** The groups of a menu, a seam between them. */
export function MenuGroups({ groups, close }: { groups: readonly MenuGroup[]; close: () => void }) {
  return groups.map((group, index) => (
    <div key={index} className={index > 0 ? 'mt-1 border-t border-seam pt-1' : ''}>
      {group.map((item) => (
        <MenuRow key={item.label} item={item} close={close} />
      ))}
    </div>
  ));
}

/**
 * The "…" menu of a tile, a folder heading or a dashboard's title row: a panel
 * of actions on the raised surface, a bottom sheet on phones. Its trigger sits
 * above the stretched link of the tile it belongs to.
 */
export function RowMenu({
  label,
  groups,
  className = '',
  align = 'end',
  leading,
}: {
  label: string;
  /** The actions, or what draws them when they must be asked for first. Drawn only while the menu is open. */
  groups: readonly MenuGroup[] | ((close: () => void) => ReactNode);
  className?: string;
  /** "start" for a trigger near the page's start, where a panel lined up with its end would be cut off. */
  align?: 'start' | 'end';
  /** Rows of their own above the groups, for an item that holds more than a label. Drawn only while the menu is open. */
  leading?: ((close: () => void) => ReactNode) | undefined;
}) {
  return (
    <Popover label={label} trigger={<Icon name="more" size={18} />} triggerClassName={TRIGGER} align={align} sheet className={`z-10 ${className}`}>
      {(close) => (
        <div role="menu" aria-label={label}>
          {leading !== undefined && <div className="mb-1 border-b border-seam pb-1">{leading(close)}</div>}
          {typeof groups === 'function' ? groups(close) : <MenuGroups groups={groups} close={close} />}
        </div>
      )}
    </Popover>
  );
}

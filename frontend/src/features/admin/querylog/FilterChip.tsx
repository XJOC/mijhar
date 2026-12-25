import { useEffect, type ReactNode } from 'react';

import { IconButton } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { moveMenuFocus } from '../../../components/menuFocus';
import { Popover } from '../../../components/Popover';
import { t } from '../../../i18n';
import { formatNumber } from '../../dashboards/charts/format';
import type { Tone } from './logWords';
import { Dot } from './marks';

// One filter of the log: a chip that says what it holds, over a menu of values with their run counts.

const CHIP =
  'inline-flex h-field items-center gap-1.5 rounded-md border bg-panel ps-2.75 pe-2.25 text-control font-medium whitespace-nowrap transition-colors duration-150 ease-standard aria-expanded:border-accent max-phone:w-full max-phone:min-w-0';

interface FilterChipProps {
  label: string;
  value: string;
  /** Whether the filter narrows anything. */
  active: boolean;
  /** The value is a name that tells what it is, so a phone has room for it alone. */
  named?: boolean;
  /** Tells the page that a menu is open, so the counts it shows are read. */
  onMenu: (open: boolean) => void;
  children: (close: () => void) => ReactNode;
}

function MenuPanel({ title, close, onMenu, children }: { title: string; close: () => void; onMenu: (open: boolean) => void; children: ReactNode }) {
  useEffect(() => {
    onMenu(true);
    return () => onMenu(false);
  }, [onMenu]);
  return (
    <div className="w-68 max-phone:w-full" onKeyDown={moveMenuFocus}>
      <div className="hidden items-center justify-between gap-2 ps-2.5 max-phone:flex">
        <span className="text-body font-semibold">{title}</span>
        <IconButton label={t('querylog.menu_close')} onClick={close}>
          <Icon name="close" />
        </IconButton>
      </div>
      {children}
    </div>
  );
}

export function FilterChip({ label, value, active, named = false, onMenu, children }: FilterChipProps) {
  return (
    <Popover
      sheet
      returnFocus
      className="max-phone:min-w-0"
      triggerClassName={`${CHIP} ${active ? 'border-seam-strong' : 'border-seam hover:border-seam-strong'}`}
      trigger={
        <>
          <span className={`font-normal text-muted ${named && active ? 'max-phone:sr-only' : ''}`}>{label}</span>
          <span className={`max-w-45 truncate max-phone:max-w-none max-phone:flex-1 max-phone:text-start ${active ? '' : 'max-[380px]:sr-only'}`}>{value}</span>
          <Icon name="chevronDown" size={16} className="ms-auto text-muted" />
        </>
      }
    >
      {(close) => (
        <MenuPanel title={label} close={close} onMenu={onMenu}>
          {children(close)}
        </MenuPanel>
      )}
    </Popover>
  );
}

interface MenuOptionProps {
  kind: 'checkbox' | 'radio';
  checked: boolean;
  label: string;
  /** Runs of this value under the other filters; null while they are on their way. */
  runs: number | null;
  help?: ReactNode;
  tone?: Tone;
  autoFocus?: boolean;
  onClick: () => void;
}

function Box({ kind, checked }: { kind: 'checkbox' | 'radio'; checked: boolean }) {
  const shape = kind === 'checkbox' ? 'rounded-xs' : 'rounded-full';
  const filled = kind === 'checkbox' ? 'border-accent bg-accent text-on-accent' : 'border-5 border-accent';
  return (
    <span aria-hidden="true" className={`grid size-4 place-items-center border ${shape} ${checked ? filled : 'border-seam-strong'}`}>
      {kind === 'checkbox' && checked && <Icon name="check" size={14} strokeWidth={2.5} />}
    </span>
  );
}

export function MenuOption({ kind, checked, label, runs, help, tone, autoFocus = false, onClick }: MenuOptionProps) {
  return (
    <button
      type="button"
      role={kind === 'checkbox' ? 'menuitemcheckbox' : 'menuitemradio'}
      aria-checked={checked}
      autoFocus={autoFocus}
      onClick={onClick}
      className={`grid min-h-field w-full grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-2.5 rounded-sm px-2.5 py-1 text-start text-control transition-colors duration-150 ease-standard hover:bg-nav-hover focus-visible:bg-nav-hover focus-visible:-outline-offset-2 max-phone:min-h-11 ${runs === 0 ? 'text-muted' : ''}`}
    >
      <Box kind={kind} checked={checked} />
      <span className="flex min-w-0 flex-col items-start">
        {tone === undefined ? <span className="w-full truncate">{label}</span> : <Dot tone={tone}>{label}</Dot>}
        {help !== undefined && <span className="w-full truncate text-label-small text-muted">{help}</span>}
      </span>
      <span className="font-figure text-figure-small text-muted">{runs === null ? '' : formatNumber(runs)}</span>
    </button>
  );
}

export function MenuList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="menu" aria-label={label} className="max-h-[min(22rem,60vh)] overflow-y-auto">
      {children}
    </div>
  );
}

export const MenuSeam = () => <div role="separator" className="mx-1.5 my-1 h-px bg-seam" />;

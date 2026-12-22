import type { ReactNode } from 'react';

import { Icon, type IconName } from '../../components/icons';
import { useIsPhone } from '../../components/useIsPhone';
import { t } from '../../i18n';
import { useLink } from './BuilderContext';
import { BuilderIcon, type BuilderIconName } from './builderIcons';

interface PillProps {
  /** Ties the pill to the lines of SQL its choice wrote; null for a pill with no lines. */
  linkKey: string | null;
  /** Its editor is open: the pill takes the inset accent ring. */
  open?: boolean;
  /** The column or filter it names is gone. */
  bad?: boolean;
  onOpen: (anchor: HTMLElement) => void;
  children: ReactNode;
}

// DESIGN.md, Question builder, Pills: 36px (44 on phones), the ground colour, a 1px seam, a 4px radius. Hover and
// the linked state fill with the raised panel; the open one takes the accent ring; a gone one turns coral.
const PILL =
  'inline-flex min-h-9 max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded-sm border bg-bg px-2.5 py-0.75 text-start text-label text-ink transition-colors duration-150 ease-standard hover:border-seam-strong hover:bg-panel-2 aria-expanded:border-accent aria-expanded:shadow-[inset_0_0_0_1px_var(--color-accent)] max-phone:min-h-11';

/** One choice of the question as a button that opens its editor. */
export function Pill({ linkKey, open = false, bad = false, onOpen, children }: PillProps) {
  const link = useLink();
  const lit = linkKey !== null && link.lit === linkKey;
  const frame = bad ? 'border-down-line' : lit ? 'border-seam-strong bg-panel-2' : 'border-seam';
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={(event) => onOpen(event.currentTarget)}
      onMouseEnter={() => linkKey !== null && link.setLit(linkKey)}
      onMouseLeave={() => linkKey !== null && link.setLit(null)}
      onFocus={() => linkKey !== null && link.setLit(linkKey)}
      onBlur={() => linkKey !== null && link.setLit(null)}
      className={`${PILL} ${frame}`}
    >
      {children}
    </button>
  );
}

/** A small muted mark in front of a pill's words. */
export function PillIcon({ name }: { name: IconName | BuilderIconName }) {
  const shared: IconName[] = ['table', 'link', 'plus', 'search', 'close'];
  return shared.includes(name as IconName) ? (
    <Icon name={name as IconName} size={16} className="text-muted" />
  ) : (
    <BuilderIcon name={name as BuilderIconName} className="text-muted" />
  );
}

/** A joining word between names, in muted text. */
export function Word({ children }: { children: ReactNode }) {
  return <span className="text-muted">{children}</span>;
}

interface AddProps {
  onOpen: (anchor: HTMLElement) => void;
  children: ReactNode;
  icon?: IconName;
  /** The first step's wide button, when there is nothing chosen yet. */
  wide?: boolean;
  disabled?: boolean;
  /** A row that already has a pill: a phone says "+ آخر", and the button keeps its full name. */
  another?: boolean;
}

/** "إضافة شرط", "ربط جدول": a quiet button that opens a picker. */
export function AddButton({ onOpen, children, icon = 'plus', wide = false, disabled = false, another = false }: AddProps) {
  const phone = useIsPhone();
  const shape = wide
    ? 'h-field w-full justify-center border border-seam-strong text-ink'
    : 'min-h-9 border border-dashed border-seam-strong px-2.5 py-1 text-ink-2 hover:bg-panel-2 hover:text-ink';
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      disabled={disabled}
      aria-label={another && phone && typeof children === 'string' ? children : undefined}
      onClick={(event) => onOpen(event.currentTarget)}
      className={`inline-flex items-center gap-1.5 rounded-sm text-label transition-colors duration-150 ease-standard max-phone:min-h-11 ${shape}`}
    >
      <Icon name={icon} size={16} className="text-muted" />
      {another && phone ? t('desk.another') : children}
    </button>
  );
}

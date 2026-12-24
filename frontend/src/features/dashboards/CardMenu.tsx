import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';

import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { StateMark } from '../mail/StateMark';
import { AlertRows } from './AlertRows';
import { bellState } from './alertLinks';
import type { ActionTool, AlertTool, CardTool, DownloadTool, FormatChoice } from './cardTools';
import { placeMenu, useMenuFollowsButton } from './menuPlacement';
import { formatRunTime } from './runTime';
import { CARD_TOOL } from './toolStyles';

// One 44px row per tool; links take the menu's ink rather than the link colour.
const ROW =
  'flex h-11 w-full items-center gap-2.5 rounded-sm px-3 text-start text-control text-ink-2 no-underline transition-colors duration-150 ease-standard hover:bg-panel hover:text-ink disabled:cursor-not-allowed disabled:opacity-60';

/** The formats as rows after a seam: "تنزيل CSV", "تنزيل PDF", 44px each (docs/design/share.md, "Card tools"). */
function FormatRows({ tool, disabled, onChoose }: { tool: DownloadTool; disabled: boolean; onChoose: (format: FormatChoice) => void }) {
  return (
    <>
      <hr className="my-1 border-seam" />
      {tool.formats.map((format) => (
        <button key={format.id} type="button" data-card-tool={format.id} disabled={disabled} onClick={() => onChoose(format)} className={ROW}>
          <Icon name={tool.icon} size={16} />
          <span>{format.label}</span>
        </button>
      ))}
    </>
  );
}

/**
 * The bell inside the card's menu, under the card's other tools: a link to a new alert when the card has none,
 * else a row that opens the card's alerts in place.
 */
function AlertSection({ tool }: { tool: AlertTool }) {
  const [open, setOpen] = useState(false);
  const section = useRef<HTMLDivElement>(null);
  // The alerts widen the menu, which was placed at its narrow width: place it again so it stays on screen.
  useEffect(() => {
    const panel = section.current?.closest<HTMLElement>('[popover]');
    const trigger = panel === null || panel === undefined ? null : document.querySelector<HTMLElement>(`[popovertarget="${panel.id}"]`);
    if (open && panel && trigger) {
      placeMenu(trigger, panel);
    }
  }, [open]);
  if (tool.summary.count === 0) {
    return (
      <Link to={tool.newTo} data-card-tool={tool.id} className={ROW}>
        <Icon name={tool.icon} size={16} />
        <span>{tool.label}</span>
      </Link>
    );
  }
  const state = bellState(tool.summary);
  return (
    <div ref={section}>
      <button type="button" data-card-tool={tool.id} aria-expanded={open} onClick={() => setOpen(!open)} className={ROW}>
        <Icon name={tool.icon} size={16} />
        <span>{tool.label}</span>
        {state !== null && <StateMark state={state} size={12} className="ms-auto" />}
      </button>
      {open && (
        <div className="w-[min(20rem,calc(100vw-1.5rem))]">
          <AlertRows tool={tool} />
        </div>
      )}
    </div>
  );
}

interface ToolRowProps {
  tool: CardTool;
  onChoose: (tool: ActionTool) => void;
  onChooseFormat: (format: FormatChoice) => void;
}

/** One tool as its menu row: a link, the format rows after a seam, or a button. */
function ToolRow({ tool, onChoose, onChooseFormat }: ToolRowProps) {
  if ('to' in tool) {
    return (
      <Link to={tool.to} data-card-tool={tool.id} className={ROW}>
        <Icon name={tool.icon} size={16} className={tool.id === 'question' ? 'rtl:-scale-x-100' : ''} />
        <span>{tool.label}</span>
      </Link>
    );
  }
  if (tool.id === 'locked') {
    return (
      <button type="button" aria-disabled="true" data-card-tool={tool.id} className="flex w-full max-w-70 items-start gap-2.5 rounded-sm px-3 py-2 text-start text-control text-muted">
        <Icon name={tool.icon} size={16} className="mt-1" />
        <span>
          {t('widget.edit')}
          <small className="block text-label-small text-pretty">{tool.reason}</small>
        </span>
      </button>
    );
  }
  if (tool.id === 'download') {
    return <FormatRows tool={tool} disabled={tool.disabled} onChoose={onChooseFormat} />;
  }
  if (tool.id === 'alert') {
    return <AlertSection tool={tool} />;
  }
  return (
    <button type="button" data-card-tool={tool.id} disabled={tool.disabled} onClick={() => onChoose(tool)} className={ROW}>
      <Icon name={tool.icon} size={16} className={tool.spinning ? 'animate-spin' : ''} />
      <span>{tool.label}</span>
    </button>
  );
}

interface CardMenuProps {
  tools: CardTool[];
  /** When the card's result arrived, said at the menu's foot. */
  ranAt?: number | undefined;
  /** Opens the card large: the first row of a two-up phone cell's menu, which has no button for it. */
  onEnlarge?: (() => void) | undefined;
}

/**
 * The card's actions by name behind its "⋯" button (DESIGN.md, Header). The menu is a native popover: it sits in the top
 * layer, so the cell's clipping cannot cut it, and the browser closes it on
 * Escape and on a click outside. Focus goes back to the button when it closes.
 */
export function CardMenu({ tools, ranAt, onEnlarge }: CardMenuProps) {
  const menuId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useMenuFollowsButton(button, menu);

  const bell = tools.find((tool) => tool.id === 'alert');
  // A card with no action left, such as one the viewer may not read, gets no button.
  if (tools.length === 0) {
    return null;
  }

  /** A row's action: the menu closes first, and the focus goes back to its button. */
  function choose(action: () => void) {
    menu.current?.hidePopover();
    button.current?.focus();
    action();
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={t('widget.menu')}
        title={t('widget.menu')}
        popoverTarget={menuId}
        data-tool=""
        className={CARD_TOOL}
      >
        <Icon name="more" size={18} />
        {bell !== undefined && bellState(bell.summary) !== null && <StateMark state={bellState(bell.summary) ?? 'ok'} outlined className="absolute end-0 top-0" />}
      </button>
      <div
        ref={menu}
        id={menuId}
        popover="auto"
        className="fixed inset-auto m-0 min-w-48 rounded-md border border-seam-strong bg-panel-2 p-1 text-ink-2"
      >
        {onEnlarge !== undefined && (
          <button type="button" data-card-tool="enlarge" onClick={() => choose(onEnlarge)} className={`${ROW} hidden max-phone:@max-[200px]:flex`}>
            <Icon name="enlarge" size={16} />
            <span>{t('board.enlarge')}</span>
          </button>
        )}
        {tools.map((tool) => (
          <ToolRow key={tool.id} tool={tool} onChoose={(chosen) => choose(chosen.onSelect)} onChooseFormat={(format) => choose(format.onSelect)} />
        ))}
        {ranAt !== undefined && (
          <p className="mt-1 border-t border-seam px-3 pt-2 pb-1.5 text-label text-muted">
            {t('widget.last_run')} <time dateTime={new Date(ranAt).toISOString()} dir="ltr">{formatRunTime(ranAt)}</time>
          </p>
        )}
      </div>
    </>
  );
}

import { useId, useRef } from 'react';
import { Link } from 'react-router';

import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import type { ActionTool, CardTool, DownloadTool, FormatChoice } from './cardTools';
import { useMenuFollowsButton } from './menuPlacement';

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
          <Icon name={tool.icon} size={15} />
          <span>{format.label}</span>
        </button>
      ))}
    </>
  );
}

/**
 * The card's actions behind one "⋯" button, for phones and screens without
 * hover (DESIGN.md, Header). The menu is a native popover: it sits in the top
 * layer, so the cell's clipping cannot cut it, and the browser closes it on
 * Escape and on a click outside. Focus goes back to the button when it closes.
 */
export function CardMenu({ tools }: { tools: CardTool[] }) {
  const menuId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useMenuFollowsButton(button, menu);

  // A card with no action left, such as one the viewer may not read, gets no button.
  if (tools.length === 0) {
    return null;
  }

  function choose(tool: ActionTool) {
    menu.current?.hidePopover();
    button.current?.focus();
    tool.onSelect();
  }

  function chooseFormat(format: FormatChoice) {
    menu.current?.hidePopover();
    button.current?.focus();
    format.onSelect();
  }

  return (
    <>
      {/* 26px drawn, 40px to touch: the extra 7px each side is an invisible layer. */}
      <button
        ref={button}
        type="button"
        aria-label={t('widget.menu')}
        title={t('widget.menu')}
        popoverTarget={menuId}
        className="relative grid size-6.5 shrink-0 place-items-center rounded-sm text-muted transition-colors duration-150 ease-standard after:absolute after:-inset-1.75 hover:bg-panel-2 hover:text-ink"
      >
        <Icon name="more" size={15} />
      </button>
      <div
        ref={menu}
        id={menuId}
        popover="auto"
        className="fixed inset-auto m-0 min-w-48 rounded-md border border-seam-strong bg-panel-2 p-1 text-ink-2"
      >
        {tools.map((tool) => {
          if (tool.id === 'edit') {
            return (
              <Link key={tool.id} to={tool.to} data-card-tool={tool.id} className={ROW}>
                <Icon name={tool.icon} size={15} />
                <span>{tool.label}</span>
              </Link>
            );
          }
          if (tool.id === 'download') {
            return <FormatRows key={tool.id} tool={tool} disabled={tool.disabled} onChoose={chooseFormat} />;
          }
          return (
            <button
              key={tool.id}
              type="button"
              data-card-tool={tool.id}
              disabled={tool.disabled}
              onClick={() => choose(tool)}
              className={ROW}
            >
              <Icon name={tool.icon} size={15} className={tool.spinning ? 'animate-spin' : ''} />
              <span>{tool.label}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

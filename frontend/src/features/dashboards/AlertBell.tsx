import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';

import { Icon } from '../../components/icons';
import { MENU } from '../../components/menu';
import { moveMenuFocus } from '../../components/menuFocus';
import { t } from '../../i18n';
import { STATE_WORD } from '../mail/alertState';
import { StateMark } from '../mail/StateMark';
import { AlertRows } from './AlertRows';
import { bellState } from './alertLinks';
import type { AlertTool } from './cardTools';
import { fill } from './drill';
import { useMenuFollowsButton } from './menuPlacement';
import { CARD_TOOL } from './toolStyles';

/** The bell's name: a card with alerts says its loudest state in words, so the mark is never the only signal. */
export function bellLabel(tool: AlertTool): string {
  const state = bellState(tool.summary);
  return state === null ? t('alert.bell_new') : fill(t('alert.bell_state'), { state: t(STATE_WORD[state]) });
}

/**
 * The card's bell. With no alert it is a link to the editor; with alerts it opens a 340px menu of them, a native
 * popover like the download menu, so the cell's clipping cannot cut it.
 */
export function AlertBell({ tool }: { tool: AlertTool }) {
  const menuId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [opened, setOpened] = useState(false);
  useMenuFollowsButton(button, menu);
  const state = bellState(tool.summary);

  useEffect(() => {
    const panel = menu.current;
    const onToggle = (event: Event) => {
      if (event instanceof ToggleEvent) {
        setOpened(event.newState === 'open');
      }
    };
    panel?.addEventListener('toggle', onToggle);
    return () => panel?.removeEventListener('toggle', onToggle);
  }, []);

  if (state === null) {
    return (
      <Link to={tool.newTo} aria-label={tool.label} title={tool.label} data-tool="" className={CARD_TOOL}>
        <Icon name="bell" size={18} />
      </Link>
    );
  }
  const label = bellLabel(tool);
  return (
    <>
      <button ref={button} type="button" aria-label={label} title={label} aria-haspopup="menu" popoverTarget={menuId} data-tool="" className={CARD_TOOL}>
        <Icon name="bell" size={18} />
        <StateMark state={state} outlined className="absolute end-0 top-0" />
      </button>
      <div ref={menu} id={menuId} popover="auto" tabIndex={-1} onKeyDown={moveMenuFocus} className={`fixed inset-auto m-0 w-85 max-w-[calc(100vw-16px)] ${MENU} max-phone:inset-x-2 max-phone:bottom-2 max-phone:w-auto`}>
        {opened && <AlertRows tool={tool} />}
      </div>
    </>
  );
}

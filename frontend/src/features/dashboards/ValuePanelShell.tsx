import { useLayoutEffect, useRef, type ReactNode } from 'react';

import { IconButton } from '../../components/Button';
import { Icon } from '../../components/icons';
import { FLOATING } from '../../components/menu';
import { t } from '../../i18n';
import { positionValuePanel } from './valuePanelPosition';

export type PanelShape = 'multi' | 'single' | 'short';

// DESIGN.md, Filter value list: 560px for a multiple choice, 360px for a single
// one, 260px for a short list. On phones every panel is a bottom sheet.
const WIDTH: Record<PanelShape, string> = { multi: 'w-140', single: 'w-90', short: 'w-65' };
const SHEET_HEIGHT: Record<PanelShape, string> = { multi: 'max-phone:h-[86vh]', single: 'max-phone:h-[86vh]', short: '' };

interface ValuePanelShellProps {
  id: string;
  label: string;
  shape: PanelShape;
  onClose: () => void;
  children: ReactNode;
}

/** The frame of the panel: a non-modal dialog under its chip, or a sheet over a scrim on phones. */
export function ValuePanelShell({ id, label, shape, onClose, children }: ValuePanelShellProps) {
  const shell = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = shell.current;
    const bar = panel?.closest('form');
    // The form shares a flex row with the tabs and can be narrower than the panel.
    let row = bar?.parentElement;
    // A short window dissolves the board's sticky bar, and the boxes around the form with it.
    while (row && getComputedStyle(row).display === 'contents') row = row.parentElement;
    // A fixed sheet has no offsetParent when opened on a phone.
    const chip = panel?.parentElement;
    if (!panel || !bar || !row || !chip) return;

    const place = () => positionValuePanel(panel, row, chip);
    place();
    const observer = new ResizeObserver(place);
    observer.observe(row);
    observer.observe(bar);
    observer.observe(panel);
    // A preceding filter's label may move this chip without resizing the row.
    for (const field of bar.children) observer.observe(field);
    window.addEventListener('resize', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [shape]);
  return (
    <>
      <div aria-hidden="true" onClick={onClose} className="fixed inset-0 z-30 hidden bg-scrim max-phone:block" />
      <div
        ref={shell}
        id={id}
        role="dialog"
        aria-label={label}
        className={`absolute start-0 top-full z-30 mt-1.5 flex max-h-[min(500px,calc(100vh-170px))] flex-col ${FLOATING} max-phone:fixed max-phone:inset-x-0 max-phone:top-auto max-phone:bottom-0 max-phone:z-35 max-phone:mt-0 max-phone:max-h-[86vh] max-phone:w-auto max-phone:rounded-t-sheet max-phone:rounded-b-none max-phone:border-b-0 ${WIDTH[shape]} ${SHEET_HEIGHT[shape]}`}
      >
        <div aria-hidden="true" className="mx-auto mt-2 mb-0.5 hidden h-1 w-9 shrink-0 rounded-xs bg-seam-strong max-phone:block" />
        <div className="hidden min-h-10 shrink-0 items-center justify-between ps-4 pe-2 max-phone:flex">
          <h2 className="text-title font-semibold">{label}</h2>
          <IconButton label={t('valuelist.close')} onClick={onClose} className="size-10">
            <Icon name="close" />
          </IconButton>
        </div>
        {children}
      </div>
    </>
  );
}

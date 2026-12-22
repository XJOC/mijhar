import { useId, useRef } from 'react';

import type { DashboardView, FilterValues } from '../../../api/types';
import { buttonClass } from '../../../components/Button';
import { useCreatePublicLink } from '../../public/linkQueries';
import { ShareIcon } from '../../public/shareIcons';
import { useDismiss } from './PanelShell';
import { ShareBody } from './ShareBody';
import { t } from '../../../i18n';

interface SharePanelProps {
  dashboard: DashboardView;
  applied: FilterValues;
  /** Held by the header, so the tag beside the title can open the same panel. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** How the button that opens the panel looks among the head's actions. */
  triggerClassName?: string;
}

/**
 * "رابط عام": the button on the dashboard header, for admins, and the panel it
 * opens. Closing the panel drops the link that was just made: the token lives in
 * this component's mutation and nowhere else, and a click outside does not close
 * the panel while that link is on screen, because it cannot be shown again.
 */
export function SharePanel({ dashboard, applied, open, onOpenChange, triggerClassName = buttonClass() }: SharePanelProps) {
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const create = useCreatePublicLink(dashboard.id);
  const { reset } = create;
  const close = () => {
    reset();
    onOpenChange(false);
    button.current?.focus();
  };
  useDismiss(open, { close, outside: !create.isSuccess }, root, button);

  return (
    <div ref={root} className="relative">
      <button ref={button} type="button" aria-haspopup="dialog" aria-expanded={open} aria-controls={panelId} onClick={() => (open ? close() : onOpenChange(true))} className={triggerClassName}>
        <ShareIcon name="globe" />
        {t('board.share')}
      </button>
      {open && <ShareBody id={panelId} dashboard={dashboard} applied={applied} create={create} onClose={close} />}
    </div>
  );
}

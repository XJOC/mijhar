import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';

import { Icon } from '../../components/icons';
import { useIsPhone } from '../../components/useIsPhone';
import { t } from '../../i18n';
import { NAMED_ACTION } from '../dashboards/cardTools';
import { DESK_SIDE } from './DeskFrame';
import { Panel, PanelBody } from './Panel';
import { HEAD_ACTION, SIDE_HEAD } from './shelfAction';

export type DisplaySettings = ReturnType<typeof useDisplaySettings>;

/**
 * "الأشكال والخيارات": beside the question, where the columns or the tables stood, and on a phone a sheet over it.
 * `always` is for whoever has nothing else to do there.
 */
export function useDisplaySettings(display: ReactNode, root: RefObject<HTMLDivElement | null>, always = false) {
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState<HTMLElement | null>(null);
  const phone = useIsPhone();
  const was = useRef(open);
  useEffect(() => {
    if (was.current === open) return;
    was.current = open;
    // The side changed under the reader, so focus goes to where it now begins, and back to what opened it.
    root.current?.querySelector<HTMLElement>(open ? '[data-back]' : '[data-settings]')?.focus();
  }, [open, root]);
  const toggle = () => {
    if (phone) setSheet(document.activeElement instanceof HTMLElement ? document.activeElement : null);
    else setOpen(!open);
  };
  const panel = phone && sheet !== null && (
    <Panel title={t('desk.options')} anchor={sheet} onClose={() => setSheet(null)}>
      <PanelBody>{display}</PanelBody>
    </Panel>
  );
  return {
    open: phone ? sheet !== null : open,
    beside: !phone && (open || always),
    /** Absent where the settings always stand in sight. */
    toggle: always && !phone ? undefined : toggle,
    panel,
  };
}

/** The button over the answer that opens them. */
export function SettingsToggle({ settings: { open, toggle } }: { settings: Pick<DisplaySettings, 'open' | 'toggle'> }) {
  return toggle && (
    <button type="button" data-settings aria-expanded={open} onClick={toggle} className={`${NAMED_ACTION} aria-expanded:bg-nav-on aria-expanded:text-ink`}>
      <Icon name="settings" />
      <span className="max-phone:hidden">{t('desk.options')}</span>
      <span className="phone:hidden">{t('desk.options_short')}</span>
    </button>
  );
}

interface DeskSideProps {
  settings: DisplaySettings;
  /** The database select; null when there is nothing to choose. */
  database: ReactNode;
  display: ReactNode;
  /** The words of the way back from the settings to `children`. */
  back: string;
  /** The columns of a question, or the tables of a SQL one. */
  children: ReactNode;
}

/** What the question is written from, or the display settings in its place. */
export function DeskSide({ settings, database, display, back, children }: DeskSideProps) {
  const id = useId();
  return (
    <aside aria-label={t('desk.side')} className={DESK_SIDE}>
      {database}
      {/* Kept while the settings are open, so a search and its place in the list are there on the way back. */}
      <div hidden={settings.beside} className="flex min-h-0 flex-1 flex-col [&[hidden]]:hidden">{children}</div>
      {settings.beside && (
        <section aria-labelledby={id} className="flex min-h-0 flex-1 flex-col">
          <div className={SIDE_HEAD}>
            <Icon name="settings" />
            <h3 id={id} className="min-w-0 flex-1 text-title font-bold">{t('desk.options')}</h3>
            {settings.toggle && <button type="button" data-back title={back} onClick={settings.toggle} className={HEAD_ACTION}>{t('builder.done')}</button>}
          </div>
          <div className="min-h-0 overflow-auto">{display}</div>
        </section>
      )}
    </aside>
  );
}

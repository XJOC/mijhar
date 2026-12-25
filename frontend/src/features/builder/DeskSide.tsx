import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';

import { Icon } from '../../components/icons';
import { useIsPhone } from '../../components/useIsPhone';
import { t } from '../../i18n';
import { NAMED_ACTION } from '../dashboards/cardTools';
import { Panel, PanelBody } from './Panel';

/** The line that names what the side holds. */
export const SIDE_HEAD = 'flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1 px-5 pt-4 pb-2.5 max-sheet:px-4';

export type DisplaySettings = ReturnType<typeof useDisplaySettings>;

/**
 * "الأشكال والخيارات": beside the answer, where the steps or the tables stood, and on a phone a sheet over it.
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

/** The database at the head of the side, on the edge its steps stand on; no room is kept where there is nothing to choose. */
export const SIDE_DATABASE = 'shrink-0 px-5 pt-4 empty:hidden max-sheet:px-4 max-phone:px-3.5 max-phone:pt-3.5';

interface DeskSideProps {
  settings: DisplaySettings;
  /** The database select; null when there is nothing to choose. */
  database: ReactNode;
  display: ReactNode;
  /** The words of the way back from the settings to `children`. */
  back: string;
  /** The steps of a question, or the tables of a SQL one. */
  children: ReactNode;
}

/** What the question is written from, or the display settings in its place. */
export function DeskSide({ settings, database, display, back, children }: DeskSideProps) {
  const id = useId();
  return (
    <aside aria-label={t('desk.side')} className="flex min-h-0 min-w-0 flex-col">
      <div className={SIDE_DATABASE}>{database}</div>
      {/* Kept while the settings are open, so the way back finds everything where it was. */}
      <div hidden={settings.beside} className="flex min-h-0 flex-1 flex-col [&[hidden]]:hidden">{children}</div>
      {settings.beside && (
        <section aria-labelledby={id} className="flex min-h-0 flex-1 flex-col">
          <div className={SIDE_HEAD}>
            <Icon name="settings" />
            <h2 id={id} className="min-w-0 flex-1 text-title font-bold">{t('desk.options')}</h2>
            {settings.toggle && <button type="button" data-back title={back} onClick={settings.toggle} className="inline-flex min-h-field shrink-0 items-center rounded-sm border border-seam-strong bg-panel px-3 text-control hover:border-muted">{t('builder.done')}</button>}
          </div>
          <div className="min-h-0 overflow-auto">{display}</div>
        </section>
      )}
    </aside>
  );
}

/*
 * The end column: the map, the selected card with its size, and the keys. On the phone the same column is the
 * page itself: the map pinned under the top bar, then the cards in the order the phone reads them.
 */
import type { Widget } from '../../../api/types';
import { Icon } from '../../../components/icons';
import { APPLE } from '../../../components/platform';
import { t } from '../../../i18n';
import { cardGlyph, cardListTitle, cardTypeLabel } from '../../editor/cardLabels';
import { BoardMap, type MapActions } from './BoardMap';
import { KEYS_ID } from './boardLook';
import { readingOrder, type Box, type Patch } from './placement';
import type { Session } from './session';
import { SizeControls } from './SizeControls';
import { phoneLine, placeWords } from './words';

export interface PanelProps {
  widgets: readonly Widget[];
  session: Session;
  actions: MapActions;
  /** A tap on a row of the phone's list; a second one lets go. */
  onPick: (id: number) => void;
  onSize: (id: number, patch: Patch) => void;
}

const GROUP = 'flex flex-col gap-2.5 border-b border-seam px-4 py-3.5 last:border-b-0';

function Selected({ widgets, session, onSize }: Pick<PanelProps, 'widgets' | 'session' | 'onSize'>) {
  const order = readingOrder(session.boxes);
  const index = order.findIndex((box) => box.id === session.selected);
  const box = order[index];
  const widget = widgets.find((item) => item.id === box?.id);
  if (box === undefined || widget === undefined) {
    return (
      <section className={`${GROUP} max-phone:hidden`}>
        <h3 className="text-label font-medium text-ink-2">{t('arrange.selected')}</h3>
        <p className="text-label text-muted">{widgets.length === 0 ? t('arrange.nothing') : t('arrange.pick_hint')}</p>
      </section>
    );
  }
  return (
    <section aria-label={t('arrange.selected')} className={`${GROUP} max-phone:hidden`}>
      <div>
        <h3 className="text-title-card font-semibold">{cardListTitle(widget)}</h3>
        <p className="text-label text-muted">
          {t(cardTypeLabel(widget))}
          {t('list.comma')} {placeWords(box)}
        </p>
      </div>
      <SizeControls box={box} onSize={(patch) => onSize(box.id, patch)} />
      {!box.heading && box.width === 4 && <p className="text-label text-muted">{t('arrange.wide_note')}</p>}
      {session.held?.how === 'keys' && <p className="text-label text-accent-text">{t('arrange.held_note')}</p>}
      <p className="text-label text-muted">{phoneLine(widget, box, index, order.length)}</p>
    </section>
  );
}

function PhoneControls({ widget, box, index, total, onSize }: { widget: Widget; box: Box; index: number; total: number; onSize: PanelProps['onSize'] }) {
  return (
    <div className="flex flex-col gap-2.5 px-0.5 pt-1 pb-1.5">
      <p className="text-label text-muted">{t('arrange.phone_hint_selected')}</p>
      <div className="flex flex-col gap-2.5 [&_button]:h-control">
        <SizeControls box={box} onSize={(patch) => onSize(box.id, patch)} />
      </div>
      <p className="text-label text-muted">{phoneLine(widget, box, index, total)}</p>
    </div>
  );
}

function PhoneList({ widgets, session, onPick, onSize }: Omit<PanelProps, 'actions'>) {
  const byId = new Map(widgets.map((widget) => [widget.id, widget]));
  const order = readingOrder(session.boxes);
  return (
    <ol aria-label={t('arrange.phone_list')} className="hidden flex-col gap-2 py-3 max-phone:flex">
      {order.map((box, index) => {
        const widget = byId.get(box.id);
        if (widget === undefined) {
          return null;
        }
        const on = session.selected === box.id;
        return (
          <li key={box.id} className="flex flex-col gap-2">
            <button
              type="button"
              data-pick={box.id}
              aria-pressed={on}
              onClick={() => onPick(box.id)}
              className={`flex min-h-13.5 w-full items-center gap-2.5 rounded-md border bg-panel px-3 py-2.5 text-start ${on ? 'border-accent inset-ring inset-ring-accent' : 'border-seam'}`}
            >
              <Icon name={cardGlyph(widget)} className="text-muted" />
              <span className="min-w-0 flex-1 text-title-card font-semibold">{cardListTitle(widget)}</span>
              <span dir="ltr" className="font-mono text-mono-small text-ink-2">
                {box.width} × {box.height}
              </span>
            </button>
            {on && <PhoneControls widget={widget} box={box} index={index} total={order.length} onSize={onSize} />}
          </li>
        );
      })}
    </ol>
  );
}

const KEY = 'rounded-sm border border-seam-strong px-1.25 font-mono text-mono-small whitespace-nowrap text-ink-2';

function Keys() {
  const rows = [
    { keys: ['Tab'], label: 'arrange.key_tab' },
    { keys: ['Space'], label: 'arrange.key_space' },
    { keys: ['← → ↑ ↓'], label: 'arrange.key_arrows' },
    { keys: ['Shift', '← → ↑ ↓'], label: 'arrange.key_shift' },
    { keys: ['Esc'], label: 'arrange.key_escape' },
    { keys: [APPLE ? '⌘Z' : 'Ctrl Z'], label: 'arrange.key_undo' },
  ] as const;
  return (
    <section className={`${GROUP} max-phone:hidden`}>
      <h3 className="text-label font-medium text-ink-2">{t('arrange.keys')}</h3>
      <dl id={KEYS_ID} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1.75 text-label text-muted">
        {rows.map((row) => (
          <div key={row.label} className="contents">
            <dt dir="ltr" className="flex gap-1 rtl:justify-end">
              {row.keys.map((key) => (
                <kbd key={key} className={KEY}>
                  {key}
                </kbd>
              ))}
            </dt>
            <dd>{t(row.label)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function ArrangePanel({ widgets, session, actions, onPick, onSize }: PanelProps) {
  return (
    <aside aria-label={t('arrange.map')} className="flex flex-col">
      <section
        className={`${GROUP} max-phone:sticky max-phone:top-13 max-phone:z-10 max-phone:-mx-3.5 max-phone:border-y max-phone:bg-panel max-phone:px-3.5 max-phone:pt-2.5 max-phone:pb-3`}
      >
        <BoardMap widgets={widgets} session={session} actions={actions} />
      </section>
      <Selected widgets={widgets} session={session} onSize={onSize} />
      <PhoneList widgets={widgets} session={session} onPick={onPick} onSize={onSize} />
      <Keys />
    </aside>
  );
}

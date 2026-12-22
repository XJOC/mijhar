import { useRef, useState } from 'react';

import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { zonesOf } from './columnActions';
import { ColumnActionList, ColumnTitle, useColumnChoice } from './ColumnMenu';
import type { Missing } from './missing';
import { MissingNotes } from './MissingNotes';
import { Panel, PanelBody } from './Panel';
import type { OpenPanel } from './panelState';
import { ShelfBody } from './ShelfBody';
import { shelfSections, type ShelfItem } from './shelfModel';
import { RepeatWarning } from './ShelfJoin';
import { TypeIcon } from './ui';

const CHIP =
  'inline-flex h-11 shrink-0 items-center gap-1.5 rounded-sm border border-seam bg-panel px-3 text-control whitespace-nowrap aria-expanded:border-accent';

/** The sheet shows the list, or one column's menu in its place: two sheets on top of each other would close each other. */
type Sheet = { item: ShelfItem | null; fromList: boolean };

/** A sheet stays open while something it opened, such as the unmatched rows of a join, is over it. */
function aloneOnTop(): boolean {
  return document.querySelectorAll('.builder-panel').length <= 1;
}

/** On phones: one sideways strip of the question's columns, and "كل الأعمدة" for the whole shelf. */
export function ColumnStrip({ onOpen, missing }: { onOpen: OpenPanel; missing: Missing[] }) {
  const { def, schema, labels } = useBuilderEnv();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [text, setText] = useState('');
  const all = useRef<HTMLButtonElement>(null);
  const anchor = useRef<HTMLElement | null>(null);
  // What the sheet opens is anchored on a button that stays when the sheet leaves.
  const open: OpenPanel = (state) => {
    setSheet(null);
    if (anchor.current ?? all.current) onOpen(state, (anchor.current ?? all.current) as HTMLElement);
  };
  const choice = useColumnChoice(open);
  const sections = shelfSections(def, schema, labels, '');
  const items = [...sections.base, ...sections.joins.flat(), ...sections.computed];
  const item = sheet?.item ?? null;
  const show = (next: Sheet, from: HTMLElement) => {
    anchor.current = from;
    setSheet(next);
  };
  const close = () => {
    if (aloneOnTop()) setSheet(null);
  };
  const edit = item && anchor.current ? choice.editor(item, anchor.current) : undefined;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex min-w-0 gap-2">
        <button ref={all} type="button" aria-haspopup="dialog" onClick={(event) => show({ item: null, fromList: true }, event.currentTarget)} className={`${CHIP} border-seam-strong text-accent-text`}>
          <Icon name="table" size={16} />
          {t('shelf.all_columns')}
        </button>
        <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
          {items.map((column) => (
            <button
              key={column.key}
              type="button"
              aria-haspopup="dialog"
              aria-expanded={item?.key === column.key}
              onClick={(event) => show({ item: column, fromList: false }, event.currentTarget)}
              className={CHIP}
            >
              <TypeIcon info={column.info} />
              <bdi>{column.label ?? column.name}</bdi>
              {zonesOf(def, column.column.ref).length > 0 && (
                <>
                  <span aria-hidden="true" data-used className="size-2 rounded-full bg-accent" />
                  <span className="sr-only">{t('shelf.used')}</span>
                </>
              )}
            </button>
          ))}
        </div>
      </div>
      <MissingNotes missing={missing} kinds={['table', 'join', 'column']} />
      {def.joins.map((join, index) => <RepeatWarning key={join.table} index={index} />)}
      {sheet && (
        <Panel
          key={item?.key ?? 'list'}
          title={item ? <ColumnTitle item={item} /> : t('builder.columns_title')}
          anchor={anchor.current}
          onClose={close}
          {...(item && sheet.fromList ? { onBack: () => setSheet({ item: null, fromList: true }) } : {})}
        >
          {item ? (
            <PanelBody>
              <ColumnActionList
                item={item}
                onChoose={(action) => {
                  setSheet(null);
                  if (anchor.current) choice.choose(item, action, anchor.current);
                }}
                onEdit={edit && (() => { setSheet(null); edit(); })}
              />
            </PanelBody>
          ) : (
            <div className="flex h-[70dvh] min-h-0 flex-col">
              <ShelfBody text={text} onText={setText} openKey={null} onPress={(column) => setSheet({ item: column, fromList: true })} onOpen={open} missing={missing} />
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}

import { useState } from 'react';

import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { zonesOf } from './columnActions';
import { ColumnActionList, ColumnTitle, useColumnChoice } from './ColumnMenu';
import type { Missing } from './missing';
import { MissingNotes } from './MissingNotes';
import { Panel, PanelBody } from './Panel';
import type { OpenPanel } from './panelState';
import { Pill } from './Pill';
import { ROW, ROW_NAME } from './RowDrop';
import { ShelfBody } from './ShelfBody';
import { RepeatWarning } from './ShelfJoin';
import { shelfSections, tableText, type ShelfItem } from './shelfModel';

// Positioned, so the hidden words for screen readers stay inside the sideways scroller instead of widening the page.
const CHIP = 'relative inline-flex h-11 shrink-0 items-center gap-2 rounded-sm border px-3 text-control whitespace-nowrap aria-expanded:bg-nav-on';

/** The sheet shows the list, or one column's menu in its place: two sheets on top of each other would close each other. */
type Sheet = { item: ShelfItem | null; fromList: boolean; anchor: HTMLElement };

/** A sheet stays open while something it opened, such as the unmatched rows of a join, is over it. */
function aloneOnTop(): boolean {
  return document.querySelectorAll('.builder-panel').length <= 1;
}

interface SheetProps {
  sheet: Sheet;
  onSheet: (next: Sheet | null) => void;
  onOpen: OpenPanel;
  missing: Missing[];
}

function ShelfSheet({ sheet, onSheet, onOpen, missing }: SheetProps) {
  const [text, setText] = useState('');
  const { item, anchor } = sheet;
  // What the sheet opens hangs on the strip's button that brought up the sheet, which stays when the sheet leaves.
  const open: OpenPanel = (state) => {
    onSheet(null);
    onOpen(state, anchor);
  };
  const choice = useColumnChoice(open);
  const edit = item ? choice.editor(item, anchor) : undefined;
  return (
    <Panel
      key={item?.key ?? 'list'}
      title={item ? <ColumnTitle item={item} /> : t('builder.columns_title')}
      anchor={anchor}
      onClose={() => { if (aloneOnTop()) onSheet(null); }}
      {...(item && sheet.fromList ? { onBack: () => onSheet({ ...sheet, item: null }) } : {})}
    >
      {item ? (
        <PanelBody>
          <ColumnActionList
            item={item}
            onChoose={(action) => {
              onSheet(null);
              choice.choose(item, action, anchor);
            }}
            onEdit={edit && (() => { onSheet(null); edit(); })}
          />
        </PanelBody>
      ) : (
        <div className="flex h-[70dvh] min-h-0 flex-col">
          <ShelfBody text={text} onText={setText} openKey={null} onPress={(column) => onSheet({ ...sheet, item: column })} onOpen={open} missing={missing} />
        </div>
      )}
    </Panel>
  );
}

/** What the question reads, as the first of its rows: a table to change, or the step before. */
function TableRow({ onOpen, gone }: { onOpen: OpenPanel; gone: boolean }) {
  const { def, labels } = useBuilderEnv();
  const name = <bdi>{tableText(labels, def.source?.table ?? def.table)}</bdi>;
  return (
    <section className={ROW}>
      <h2 className={ROW_NAME}>{t('desk.row_table')}</h2>
      {def.source ? <p className="flex min-h-field flex-wrap items-center gap-x-2 text-control">{name}<span className="text-ink-2">{t('builder.stage_source')}</span></p> : (
        <Pill select bad={gone} linkKey="table" onOpen={(anchor) => onOpen({ kind: 'table' }, anchor)}>{name}</Pill>
      )}
    </section>
  );
}

/** On phones the columns are rows of the question like the rest: its table, then a sideways strip that opens the whole shelf. */
export function ColumnStrip({ onOpen, missing }: { onOpen: OpenPanel; missing: Missing[] }) {
  const { def, schema, labels } = useBuilderEnv();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const sections = shelfSections(def, schema, labels, '');
  const items = [...sections.base, ...sections.joins.flat(), ...sections.computed];
  const item = sheet?.item ?? null;
  // Size containment: the chips must never widen the page, whatever holds the strip.
  return (
    <div className="w-full min-w-0 px-4 [contain:inline-size]">
      <TableRow onOpen={onOpen} gone={!schema.tables.some((table) => table.name === def.table)} />
      <section className={ROW}>
        <h2 className={ROW_NAME}>{t('builder.columns_title')}</h2>
        <div className="-me-4 flex min-w-0 flex-1 gap-1.5 overflow-x-auto pe-4">
          <button type="button" aria-haspopup="dialog" onClick={(event) => setSheet({ item: null, fromList: true, anchor: event.currentTarget })} className={`${CHIP} border-transparent bg-nav-on`}>
            {t('shelf.all_columns')}
          </button>
          {items.map((column) => {
            const used = zonesOf(def, column.column.ref).length > 0;
            return (
              <button
                key={column.key}
                type="button"
                data-column={column.key}
                data-used={used || undefined}
                aria-haspopup="dialog"
                aria-expanded={item?.key === column.key}
                onClick={(event) => setSheet({ item: column, fromList: false, anchor: event.currentTarget })}
                className={`${CHIP} ${used ? 'border-ink font-bold' : 'border-seam-strong'}`}
              >
                <bdi>{column.label ?? column.name}</bdi>
                {used && <span className="sr-only">{t('shelf.used')}</span>}
              </button>
            );
          })}
        </div>
      </section>
      <div className="flex flex-col gap-1 py-1 empty:hidden">
        <MissingNotes missing={missing} kinds={['table', 'join', 'column']} />
        {def.joins.map((join, index) => <RepeatWarning key={join.table} index={index} />)}
      </div>
      {sheet && <ShelfSheet sheet={sheet} onSheet={setSheet} onOpen={onOpen} missing={missing} />}
    </div>
  );
}

import type { DragEvent } from 'react';

import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import { useBuilderEnv } from './BuilderContext';
import { zonesOf } from './columnActions';
import { endColumnDrag, startColumnDrag } from './columnDrag';
import { saveMeasure, takenResultNames } from './defOps';
import { defaultMeasureName } from './defaultNames';
import { suggestJoins } from './joinSuggestions';
import { displayName } from './labels';
import type { Missing } from './missing';
import { MissingNotes } from './MissingNotes';
import { GroupHeading, NoMatches, SearchField } from './Options';
import type { OpenPanel } from './panelState';
import { sectionsEmpty, shelfSections, type ShelfItem, type ShelfSections } from './shelfModel';
import { JoinHead } from './ShelfJoin';
import { Hint, Id, NameView, TableName, TypeIcon, typeWord } from './ui';

const ACTION =
  'inline-flex min-h-field items-center gap-1.5 rounded-sm px-2 text-label text-accent-text hover:bg-accent-wash max-phone:min-h-11';

interface ColumnsProps {
  items: ShelfItem[];
  openKey: string | null;
  onPress: (item: ShelfItem, anchor: HTMLElement) => void;
}

/** Each column is a button that opens its menu, and can be dragged to a row. */
function Columns({ items, openKey, onPress }: ColumnsProps) {
  const { def } = useBuilderEnv();
  return items.map((item) => {
    const used = zonesOf(def, item.column.ref).length > 0;
    return (
      <button
        key={item.key}
        type="button"
        data-column={item.key}
        draggable
        onDragStart={(event: DragEvent) => startColumnDrag(event, item.column, item.label ?? item.name)}
        onDragEnd={endColumnDrag}
        aria-haspopup="dialog"
        aria-expanded={openKey === item.key}
        onClick={(event) => onPress(item, event.currentTarget)}
        className="relative flex min-h-option w-full shrink-0 cursor-grab items-center gap-2 px-3 py-0.5 text-start text-control hover:bg-panel-2 focus-visible:outline-offset-[-2px] active:cursor-grabbing aria-expanded:bg-accent-wash max-phone:min-h-11"
      >
        <TypeIcon info={item.info} />
        <span className="min-w-0 flex-1">
          <NameView name={displayName(item.label, item.name)} />
          <span className="sr-only"> {typeWord(item.info)}</span>
        </span>
        {used && (
          <>
            <span aria-hidden="true" data-used className="size-2 shrink-0 rounded-full bg-accent" />
            <span className="sr-only">{t('shelf.used')}</span>
          </>
        )}
        <Icon name="chevronDown" size={14} className="text-muted" />
      </button>
    );
  });
}

/** A count has no column, so it sits with the table's name. */
function RowCount({ onOpen }: { onOpen: OpenPanel }) {
  const { def, onDef } = useBuilderEnv();
  const index = def.measures.findIndex((measure) => measure.fn === 'count');
  const counted = def.measures[index];
  return (
    <button
      type="button"
      // The sheet on phones focuses this first; the search field would raise the keyboard over the columns.
      data-first
      onClick={(event) => {
        if (counted) onOpen({ kind: 'measure', index, draft: counted, join: null }, event.currentTarget);
        else onDef?.(saveMeasure(def, null, { fn: 'count', as: defaultMeasureName({ fn: 'count' }, takenResultNames(def)) }));
      }}
      className={ACTION}
    >
      <Icon name={counted ? 'check' : 'plus'} size={16} />
      {t('builder.fn.count')}
      {counted && <span className="sr-only">{t('shelf.used')}</span>}
    </button>
  );
}

/** The table's name, "غيّر الجدول" and the row count. A later stage has no table to change, so it says what it reads. */
function TableHead({ onOpen, gone }: { onOpen: OpenPanel; gone: boolean }) {
  const { def, schema } = useBuilderEnv();
  const table = def.source?.table ?? def.table;
  const rows = schema.tables.find((item) => item.name === def.table)?.approx_rows;
  return (
    <div className="flex flex-col gap-0.5 px-3 pt-2 pb-1">
      {def.source && <span className="text-label text-muted">{t('builder.stage_source')}</span>}
      <h3 className="flex items-center gap-2 text-body font-semibold">
        <Icon name="table" size={18} className="text-muted" />
        <span className="min-w-0 flex-1">
          <TableName table={table} struck={gone} />
        </span>
        {gone ? (
          <span className="text-label font-normal text-down">{t('builder.gone')}</span>
        ) : (
          !def.source && rows != null && (
            <span className="text-label font-normal whitespace-nowrap text-muted">≈ {formatNumber(rows)} {t('builder.limit_rows')}</span>
          )
        )}
      </h3>
      <div className="-mx-2 flex flex-wrap items-center justify-between gap-1">
        {!gone && <RowCount onOpen={onOpen} />}
        {!def.source && (
          <button type="button" aria-haspopup="dialog" onClick={(event) => onOpen({ kind: 'table' }, event.currentTarget)} className={`${ACTION} ms-auto`}>
            <Icon name="updown" size={16} />
            {t('shelf.change_table')}
          </button>
        )}
      </div>
    </div>
  );
}

interface ListProps extends Omit<ColumnsProps, 'items'> {
  sections: ShelfSections;
  searching: boolean;
  onOpen: OpenPanel;
  missing: Missing[];
}

function GroupList({ sections, searching, onOpen, missing, ...press }: ListProps) {
  const { def } = useBuilderEnv();
  return (
    <>
      <Columns items={sections.base} {...press} />
      {def.joins.map((join, index) => {
        const items = sections.joins[index] ?? [];
        return searching && items.length === 0 ? null : (
          <section key={join.table} className="border-t border-seam pb-1">
            <JoinHead index={index} onOpen={onOpen} missing={missing} />
            <Columns items={items} {...press} />
          </section>
        );
      })}
      {sections.related.length > 0 && (
        <div className="border-t border-seam px-3 pt-1.5">
          <h4 className="text-control font-semibold">{t('shelf.related')}</h4>
          <p className="text-label-small text-muted text-pretty">{t('shelf.related_note')}</p>
        </div>
      )}
      {sections.related.map((group) => (
        <section key={group.table}>
          <h5>
            <GroupHeading>
              <span className="text-control font-semibold text-ink"><TableName table={group.table} /></span>
              <span>{t('builder.via')} <Id>{group.via}</Id></span>
            </GroupHeading>
          </h5>
          <Columns items={group.items} {...press} />
        </section>
      ))}
      {sections.computed.length > 0 && (
        <section className="border-t border-seam">
          <h4><GroupHeading>{t('builder.computed_group')}</GroupHeading></h4>
          <Columns items={sections.computed} {...press} />
        </section>
      )}
    </>
  );
}

/** "عمود محسوب" and "اربط جدولاً", always in reach under the list. */
function Foot({ onOpen }: { onOpen: OpenPanel }) {
  const { def, schema, limited } = useBuilderEnv();
  const used = new Set([def.table, ...def.joins.map((join) => join.table)]);
  const canJoin = schema.tables.some((table) => !used.has(table.name));
  if (limited && !canJoin) return null;
  return (
    <div className="flex shrink-0 flex-wrap gap-1 border-t border-seam bg-panel px-1 py-0.5">
      {!limited && (
        <button type="button" aria-haspopup="dialog" onClick={(event) => onOpen({ kind: 'computed', index: null }, event.currentTarget)} className={ACTION}>
          <Icon name="plus" size={16} />
          {t('builder.computed_add')}
        </button>
      )}
      {canJoin && (
        <button type="button" aria-haspopup="dialog" onClick={(event) => onOpen({ kind: 'join-add' }, event.currentTarget)} className={ACTION}>
          <Icon name="link" size={16} />
          {t('shelf.join_add')}
        </button>
      )}
    </div>
  );
}

interface BodyProps extends Omit<ColumnsProps, 'items'> {
  text: string;
  onText: (text: string) => void;
  onOpen: OpenPanel;
  missing: Missing[];
}

/** The whole shelf: the table head and the search stay, the columns scroll. */
export function ShelfBody({ text, onText, onOpen, missing, ...press }: BodyProps) {
  const { def, schema, labels } = useBuilderEnv();
  const table = schema.tables.find((item) => item.name === def.table);
  const sections = shelfSections(def, schema, labels, text);
  const searching = text.trim() !== '';
  const unlinked = !def.source && def.joins.length === 0 && suggestJoins(def, schema).length === 0 && schema.tables.length > 1;
  return (
    <>
      <div className="shrink-0 border-b border-seam">
        <TableHead onOpen={onOpen} gone={!table} />
        <SearchField value={text} onChange={onText} label={t('builder.search_column')} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto py-1">
        <div className="flex flex-col gap-1 px-3 empty:hidden">
          <MissingNotes missing={missing} kinds={['table', 'column']} />
        </div>
        {table?.columns.length === 0 && <p className="px-3 py-2 text-label text-muted">{t('shelf.no_columns')}</p>}
        {searching && sectionsEmpty(sections) && <NoMatches />}
        <GroupList sections={sections} searching={searching} onOpen={onOpen} missing={missing} {...press} />
        {unlinked && table && (
          <div className="px-3 py-2">
            <Hint>{t('builder.no_fk_before')} <Id>{def.table}</Id> {t('builder.no_fk_after')}</Hint>
          </div>
        )}
      </div>
      <Foot onOpen={onOpen} />
    </>
  );
}

import type { DragEvent } from 'react';

import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { zonesOf } from './columnActions';
import { endColumnDrag, startColumnDrag } from './columnDrag';
import { suggestJoins } from './joinSuggestions';
import { tableLabel } from './labels';
import type { Missing } from './missing';
import { MissingNotes } from './MissingNotes';
import { NoMatches, SearchField } from './Options';
import type { OpenPanel } from './panelState';
import { sectionsEmpty, shelfSections, tableText, type ShelfItem, type ShelfSections } from './shelfModel';
import { HEAD_ACTION, SHELF_ACTION, SIDE_HEAD } from './shelfAction';
import { GroupHead, JoinHead } from './ShelfJoin';
import { ColumnIcon, Hint, Id, typeWord } from './ui';

interface ColumnsProps {
  items: ShelfItem[];
  openKey: string | null;
  onPress: (item: ShelfItem, anchor: HTMLElement) => void;
}

/** The admin's name with the database's own at the far end of the row, or the database's alone. */
function ItemName({ item }: { item: ShelfItem }) {
  if (item.label === null) return <span className="col-span-2 min-w-0"><Id>{item.name}</Id></span>;
  return (
    <>
      <bdi className="min-w-0 wrap-anywhere">{item.label}</bdi>
      {/* A box that runs left to right, so a long name is cut at its own end. */}
      <span className="flex min-w-0 justify-end font-normal">
        <bdi dir="ltr" title={item.name} className="min-w-0 truncate font-mono text-mono-small text-ink-2">{item.name}</bdi>
      </span>
    </>
  );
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
        className={`relative grid min-h-10.5 w-full shrink-0 cursor-grab grid-cols-[1.5rem_auto_minmax(0,1fr)_1.25rem] items-center gap-2 rounded-sm px-2 py-0.5 text-start text-control hover:bg-nav-hover focus-visible:outline-offset-[-2px] active:cursor-grabbing aria-expanded:bg-nav-on max-phone:min-h-11 ${used ? 'font-bold' : ''}`}
      >
        <ColumnIcon column={item.column.ref} info={item.info} className="text-ink-2" />
        <ItemName item={item} />
        <Icon name={used ? 'check' : 'plus'} data-used={used || undefined} className="text-ink-2" />
        <span className="sr-only"> {typeWord(item.info)}{used && ` ${t('shelf.used')}`}</span>
      </button>
    );
  });
}

/** The table's name and "غيّر الجدول". A later stage has no table to change, so it says what it reads. */
function TableHead({ onOpen, gone }: { onOpen: OpenPanel; gone: boolean }) {
  const { def, labels } = useBuilderEnv();
  const table = def.source?.table ?? def.table;
  const named = tableLabel(labels, table) !== null;
  return (
    <div className={SIDE_HEAD}>
      <Icon name="table" />
      {/* The sheet on phones opens on this; the search field would raise the keyboard over the columns. */}
      <h3 data-first tabIndex={-1} title={named ? table : undefined} className={`min-w-0 flex-1 text-title font-bold wrap-anywhere outline-none ${gone ? 'text-down' : ''}`}>
        {def.source && <span className="block text-label font-normal text-ink-2">{t('builder.stage_source')}</span>}
        <span className={gone ? 'line-through decoration-1' : ''}>{named ? <bdi>{tableText(labels, table)}</bdi> : <bdi dir="ltr" className="font-mono text-code">{table}</bdi>}</span>
        {gone && <span className="text-label font-normal"> {t('builder.gone')}</span>}
      </h3>
      {!def.source && (
        <button type="button" aria-haspopup="dialog" onClick={(event) => onOpen({ kind: 'table' }, event.currentTarget)} className={HEAD_ACTION}>{t('shelf.change_table')}</button>
      )}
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
  const { def, labels } = useBuilderEnv();
  return (
    <>
      <Columns items={sections.base} {...press} />
      {def.joins.map((join, index) => {
        const items = sections.joins[index] ?? [];
        return searching && items.length === 0 ? null : (
          <section key={join.table}>
            <JoinHead index={index} onOpen={onOpen} missing={missing} />
            <Columns items={items} {...press} />
          </section>
        );
      })}
      {sections.computed.length > 0 && (
        <section>
          <GroupHead>{t('builder.computed_group')}</GroupHead>
          <Columns items={sections.computed} {...press} />
        </section>
      )}
      {sections.related.map((group) => (
        <section key={group.table}>
          <GroupHead note={t('shelf.linked_to').replace('{table}', tableText(labels, group.from))}><bdi>{tableText(labels, group.table)}</bdi></GroupHead>
          <Columns items={group.items} {...press} />
        </section>
      ))}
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
    <div className="flex shrink-0 flex-wrap gap-x-1 border-t border-seam px-3 py-1.5">
      {!limited && (
        <button type="button" aria-haspopup="dialog" onClick={(event) => onOpen({ kind: 'computed', index: null }, event.currentTarget)} className={SHELF_ACTION}>
          <Icon name="plus" size={16} />
          {t('builder.computed_add')}
        </button>
      )}
      {canJoin && (
        <button type="button" aria-haspopup="dialog" onClick={(event) => onOpen({ kind: 'join-add' }, event.currentTarget)} className={SHELF_ACTION}>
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

/** The whole shelf: the table's name and the search stay, the columns scroll. */
export function ShelfBody({ text, onText, onOpen, missing, ...press }: BodyProps) {
  const { def, schema, labels } = useBuilderEnv();
  const table = schema.tables.find((item) => item.name === def.table);
  const sections = shelfSections(def, schema, labels, text);
  const searching = text.trim() !== '';
  const unlinked = !def.source && def.joins.length === 0 && suggestJoins(def, schema).length === 0 && schema.tables.length > 1;
  return (
    <>
      <div className="shrink-0">
        <TableHead onOpen={onOpen} gone={!table} />
        <SearchField value={text} onChange={onText} label={t('builder.search_column')} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        <div className="flex flex-col gap-1 px-2 empty:hidden">
          <MissingNotes missing={missing} kinds={['table', 'column']} />
        </div>
        {table?.columns.length === 0 && <p className="px-2 py-2 text-control text-ink-2">{t('shelf.no_columns')}</p>}
        {searching && sectionsEmpty(sections) && <NoMatches />}
        <GroupList sections={sections} searching={searching} onOpen={onOpen} missing={missing} {...press} />
        {unlinked && table && (
          <div className="px-2 py-3">
            <Hint>{t('builder.no_fk_before')} <Id>{def.table}</Id> {t('builder.no_fk_after')}</Hint>
          </div>
        )}
      </div>
      <Foot onOpen={onOpen} />
    </>
  );
}

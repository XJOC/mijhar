import type { ReactNode } from 'react';

import { COMPARISONS } from '../../api/builder';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { saveMeasure, takenResultNames, uniqueName } from './defOps';
import { joinDirection } from './joinDirection';
import { JoinStats } from './JoinStats';
import type { Missing } from './missing';
import { MissingNotes } from './MissingNotes';
import type { OpenPanel } from './panelState';
import { SHELF_ACTION } from './shelfAction';
import { tableText } from './shelfModel';
import { Id } from './ui';

/** Says that a join may count a row more than once, and offers the count that does not. */
export function RepeatWarning({ index }: { index: number }) {
  const { def, schema, onDef } = useBuilderEnv();
  const join = def.joins[index];
  if (!join) return null;
  const direction = joinDirection(join, schema);
  if (join.kind === 'right_outer' ? direction === 'one_to_many' : direction === 'many_to_one') return null;
  const source = join.kind === 'right_outer' ? join.table : def.table;
  const keys = schema.tables.find((item) => item.name === source)?.columns.filter((c) => c.primary_key);
  const key = keys?.length === 1 ? keys[0] : undefined;
  const already = def.measures.some((m) => m.fn === 'distinct' && 'table' in m.column && m.column.table === source && m.column.name === key?.name);
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-label text-ink-2">
      <Icon name="warn" size={16} className="text-warn" />
      <span className="min-w-0 flex-1">{t('builder.join_repeat')}</span>
      {key && onDef && !already && def.measures.length < 20 && (
        <button
          type="button"
          className="min-h-option text-start text-accent-text underline underline-offset-2 max-phone:min-h-11"
          onClick={() => onDef(saveMeasure(def, null, { fn: 'distinct', column: { table: source, name: key.name }, as: uniqueName('distinct_count', takenResultNames(def)) }))}
        >
          {t('builder.join_distinct')} <Id>{`${source}.${key.name}`}</Id>
        </button>
      )}
    </div>
  );
}

const KIND_WORD = { inner: 'builder.join_hits', right_outer: 'builder.keep_right' } as const;

/** A group's name and, beside it, how it hangs together with the question's tables. */
export function GroupHead({ children, note, title }: { children: ReactNode; note?: ReactNode; title?: string }) {
  return (
    <h4 title={title} className="flex flex-wrap items-baseline gap-x-2 px-2 pt-4 pb-0.5 text-control font-bold">
      {children}
      {note !== undefined && <span className="text-label font-normal text-ink-2">{note}</span>}
    </h4>
  );
}

/**
 * The head of a joined table: its name, what it is linked to, and in words what the link does to the rows when it does
 * more than add columns. The pair of columns that links them is on hover, and in the editor.
 */
export function JoinHead({ index, onOpen, missing }: { index: number; onOpen: OpenPanel; missing: Missing[] }) {
  const { def, labels } = useBuilderEnv();
  const join = def.joins[index];
  if (!join) return null;
  const own = missing.filter((item) => item.source.kind === 'join' && item.source.index === index);
  const bad = own.length > 0;
  const kind = join.kind === 'inner' || join.kind === 'right_outer' ? `${t('list.comma')} ${t(KIND_WORD[join.kind])}` : '';
  const pairs = [join, ...(join.and ?? [])].map((key) => `${join.from}.${key.column} ${COMPARISONS[key.comparison ?? 'eq']} ${join.table}.${key.ref_column}`).join(', ');
  const edit = (
    <button type="button" aria-haspopup="dialog" onClick={(event) => onOpen({ kind: 'join-edit', index }, event.currentTarget)} className={SHELF_ACTION}>
      {t('shelf.edit_join')}
    </button>
  );
  return (
    <>
      <GroupHead title={pairs} note={`${t('shelf.linked_to').replace('{table}', tableText(labels, join.from))}${kind}`}>
        <bdi className={bad ? 'text-down line-through decoration-1' : ''}>{tableText(labels, join.table)}</bdi>
      </GroupHead>
      {bad ? edit : <JoinStats key={JSON.stringify([def.table, def.joins.slice(0, index + 1)])} index={index} lead={edit} />}
      <div className="px-2">
        <RepeatWarning index={index} />
        <MissingNotes missing={own} kinds={['join']} />
      </div>
    </>
  );
}

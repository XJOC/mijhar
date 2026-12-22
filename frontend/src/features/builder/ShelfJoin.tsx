import { COMPARISONS } from '../../api/builder';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { saveMeasure, takenResultNames, uniqueName } from './defOps';
import { joinDirection } from './joinDirection';
import { JoinGlyph } from './JoinKeys';
import { JoinStats } from './JoinStats';
import type { Missing } from './missing';
import { MissingNotes } from './MissingNotes';
import type { OpenPanel } from './panelState';
import { Id, TableColumnName, TableName } from './ui';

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

/** The head of a joined table: how it is linked (press to change), what the link does to the rows, and what is gone. */
export function JoinHead({ index, onOpen, missing }: { index: number; onOpen: OpenPanel; missing: Missing[] }) {
  const { def } = useBuilderEnv();
  const join = def.joins[index];
  if (!join) return null;
  const own = missing.filter((item) => item.source.kind === 'join' && item.source.index === index);
  const bad = own.length > 0;
  const word = join.kind === 'inner' || join.kind === 'right_outer' ? KIND_WORD[join.kind] : 'builder.join_all';
  return (
    <div className="flex flex-col gap-1.5 px-3 pt-3 pb-1">
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={(event) => onOpen({ kind: 'join-edit', index }, event.currentTarget)}
        className={`flex min-h-field w-full flex-col gap-0.5 rounded-sm border px-2.5 py-1.5 text-start hover:bg-panel-2 max-phone:min-h-11 ${bad ? 'border-down-line' : 'border-seam'}`}
      >
        <span className="flex w-full items-center gap-2">
          <span className="min-w-0 flex-1 text-control font-semibold">
            <TableName table={join.table} struck={bad} />
          </span>
          <Icon name="link" size={16} className="text-accent-text" />
          <span className="text-label text-accent-text">{t('shelf.edit_join')}</span>
        </span>
        <span className="flex items-center gap-1.5 text-label text-muted">
          <JoinGlyph kind={join.kind} />
          {t('builder.joined')} · {t(word)}
        </span>
        {[join, ...(join.and ?? [])].map((key, i) => (
          <bdi key={i} dir="ltr" className="text-label text-muted">
            <TableColumnName table={join.from} name={key.column} qualified /> {COMPARISONS[key.comparison ?? 'eq']}{' '}
            <TableColumnName table={join.table} name={key.ref_column} qualified />
          </bdi>
        ))}
      </button>
      <RepeatWarning index={index} />
      <MissingNotes missing={own} kinds={['join']} />
      {!bad && <JoinStats key={JSON.stringify([def.table, def.joins.slice(0, index + 1)])} index={index} />}
    </div>
  );
}

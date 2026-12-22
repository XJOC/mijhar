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

const ACTION =
  'inline-flex min-h-field items-center gap-1.5 rounded-sm px-2 text-label text-accent-text hover:bg-accent-wash disabled:opacity-60 max-phone:min-h-11';

/**
 * The head of a joined table, two lines tall: its name with the pair of columns that links it, then the actions.
 * What the link does to the rows shows as its mark; what may repeat or is gone shows in words.
 */
export function JoinHead({ index, onOpen, missing }: { index: number; onOpen: OpenPanel; missing: Missing[] }) {
  const { def, labels } = useBuilderEnv();
  const join = def.joins[index];
  if (!join) return null;
  const own = missing.filter((item) => item.source.kind === 'join' && item.source.index === index);
  const bad = own.length > 0;
  const word = t(join.kind === 'inner' || join.kind === 'right_outer' ? KIND_WORD[join.kind] : 'builder.join_all');
  // Original names only: the admin's names are on the columns below, and both would not fit this width.
  const pairs = [join, ...(join.and ?? [])].map((key) => `${join.from}.${key.column} ${COMPARISONS[key.comparison ?? 'eq']} ${join.table}.${key.ref_column}`).join(', ');
  const edit = (
    <button type="button" aria-haspopup="dialog" onClick={(event) => onOpen({ kind: 'join-edit', index }, event.currentTarget)} className={ACTION}>
      <Icon name="link" size={16} />
      {t('shelf.edit_join')}
    </button>
  );
  return (
    <div className="flex flex-col px-3">
      <div className="mt-0.5 flex h-5.5 items-center gap-1.5">
        {/* The admin's name alone: the original is in the pair beside it, which needs the room. */}
        <h4 className={`max-w-[45%] shrink-0 truncate text-control font-semibold ${bad ? 'text-down line-through decoration-1' : ''}`}>
          <bdi>{tableText(labels, join.table)}</bdi>
        </h4>
        <bdi dir="ltr" title={pairs} className="min-w-0 flex-1 truncate text-end font-mono text-mono-small text-muted">
          {pairs}
        </bdi>
      </div>
      <div className="relative -mx-2">
        {/* On the actions' line, where there is room to spare. */}
        <span title={word} className="absolute end-2 top-0 flex h-field items-center max-phone:h-11">
          <JoinGlyph kind={join.kind} />
          <span className="sr-only">{word}</span>
        </span>
        {bad ? edit : <JoinStats key={JSON.stringify([def.table, def.joins.slice(0, index + 1)])} index={index} lead={edit} plain={ACTION} />}
      </div>
      <RepeatWarning index={index} />
      <MissingNotes missing={own} kinds={['join']} />
    </div>
  );
}

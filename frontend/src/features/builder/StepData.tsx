import { COMPARISONS } from '../../api/builder';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import { useBuilderEnv, useLink } from './BuilderContext';
import { BuilderIcon } from './builderIcons';
import { hasSummary, saveMeasure, takenResultNames, uniqueName } from './defOps';
import { joinDirection } from './joinDirection';
import { JoinGlyph } from './JoinKeys';
import { JoinStats } from './JoinStats';
import { suggestJoins } from './joinSuggestions';
import type { Missing } from './missing';
import { sourceKey } from './missing';
import { MissingNotes } from './MissingNotes';
import { AddButton, Pill, Word } from './Pill';
import type { OpenPanel } from './panelState';
import { Pills, StepSection } from './StepSection';
import { Hint, Id, TableColumnName, TableName } from './ui';

interface StepProps {
  openKey: string | null;
  onOpen: OpenPanel;
  missing: Missing[];
}

/** Hover and focus light the lines of SQL a row wrote, and the lit line lights the row (the pill-to-SQL link). */
function useRowLink(key: string, bad: boolean) {
  const link = useLink();
  const frame = bad ? 'border-down-line' : link.lit === key ? 'border-seam-strong bg-panel-2' : 'border-seam';
  return {
    frame,
    handlers: {
      onMouseEnter: () => link.setLit(key),
      onMouseLeave: () => link.setLit(null),
      onFocus: () => link.setLit(key),
      onBlur: () => link.setLit(null),
    },
  };
}

function BaseTable({ openKey, onOpen, bad }: Pick<StepProps, 'openKey' | 'onOpen'> & { bad: boolean }) {
  const { def, schema } = useBuilderEnv();
  const row = useRowLink('table', bad);
  const rows = schema.tables.find((table) => table.name === def.table)?.approx_rows ?? null;
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-expanded={openKey === 'table'}
      onClick={(event) => onOpen({ kind: 'table' }, event.currentTarget)}
      {...row.handlers}
      className={`question-pill flex min-h-field max-w-full flex-wrap items-center gap-2 rounded-sm border bg-bg px-2.5 text-start text-control transition-colors duration-150 ease-standard hover:border-seam-strong hover:bg-panel-2 aria-expanded:border-accent aria-expanded:shadow-[inset_0_0_0_1px_var(--color-accent)] max-phone:min-h-11 ${row.frame}`}
    >
      <Icon name="table" size={16} className="text-muted" />
      {def.source ? <><span>{t('builder.stage_source')}</span><TableName table={def.source.table} struck={bad} /></> : <TableName table={def.table} struck={bad} />}
      {bad ? (
        <span className="ms-auto text-label text-down">{t('builder.gone')}</span>
      ) : !def.source && (
        <span dir="ltr" className="ms-auto font-mono text-mono-small text-muted">
          {rows === null ? t('builder.view') : `≈ ${formatNumber(rows)}`}
        </span>
      )}
    </button>
  );
}

function RepeatWarning({ index }: { index: number }) {
  const { def, schema, onDef } = useBuilderEnv();
  const join = def.joins[index];
  if (!join) return null;
  const direction = joinDirection(join, schema);
  if (join.kind === 'right_outer' ? direction === 'one_to_many' : direction === 'many_to_one') return null;
  const source = join.kind === 'right_outer' ? join.table : def.table;
  const keys = schema.tables.find((item) => item.name === source)?.columns.filter((c) => c.primary_key);
  const key = keys?.length === 1 ? keys[0] : undefined;
  const already = def.measures.some((m) => m.fn === 'distinct' && 'table' in m.column && m.column.table === source && m.column.name === key?.name);
  return <div className="flex flex-wrap items-center gap-2 text-label text-ink-2">
    <Icon name="warn" size={16} className="text-warn" />{t('builder.join_repeat')}
    {key && onDef && !already && def.measures.length < 20 && (
      <button type="button" className="text-accent-text underline underline-offset-2"
        onClick={() => onDef(saveMeasure(def, null, { fn: 'distinct', column: { table: source, name: key.name }, as: uniqueName('distinct_count', takenResultNames(def)) }))}>
        {t('builder.join_distinct')} <Id>{`${source}.${key.name}`}</Id>
      </button>
    )}
  </div>;
}

function JoinRow({ index, openKey, onOpen, bad }: Pick<StepProps, 'openKey' | 'onOpen'> & { index: number; bad: boolean }) {
  const { def } = useBuilderEnv();
  const join = def.joins[index];
  const linkKey = `join:${String(index)}`;
  if (!join) return null;
  const edit = (anchor: HTMLElement) => onOpen({ kind: 'join-edit', index }, anchor);
  const fields = def.columns.filter((c) => 'table' in c && c.table === join.table).length;
  return (
    <StepSection title="builder.join_keys" stage={bad ? undefined : index}>
      <Pill linkKey={linkKey} bad={bad} open={openKey === linkKey} onOpen={edit}>
        <TableName table={join.table} struck={bad} />
        <JoinGlyph kind={join.kind} />{t(join.kind === 'inner' ? 'builder.join_hits' : join.kind === 'right_outer' ? 'builder.keep_right' : 'builder.join_all')}
      </Pill>
      {[join, ...(join.and ?? [])].map((key, i) => (
        <Pill key={i} linkKey={linkKey} bad={bad} open={openKey === linkKey} onOpen={edit}>
          <bdi dir="ltr"><TableColumnName table={join.from} name={key.column} qualified /> {COMPARISONS[key.comparison ?? 'eq']} <TableColumnName table={join.table} name={key.ref_column} qualified /></bdi>
        </Pill>
      ))}
      {!hasSummary(def) && <Pill linkKey={null} onOpen={(anchor) => onOpen({ kind: 'columns' }, anchor)}>
        {t('builder.columns_title')} ({fields})
      </Pill>}
      {!bad && <JoinStats key={JSON.stringify([def.table, def.joins.slice(0, index + 1)])} index={index} />}
      <RepeatWarning index={index} />
    </StepSection>
  );
}

function rowColumnsText(count: number, all: number): string {
  return count === 0 ? t('builder.columns_all') : t('builder.columns_some').replace('{count}', String(count)).replace('{all}', String(all));
}

/** The computed columns, which are SQL expressions, and the way to add one. */
function ComputedColumns({ openKey, onOpen }: Pick<StepProps, 'openKey' | 'onOpen'>) {
  const { def } = useBuilderEnv();
  return (
    <Pills>
      {def.computed.map((column, index) => (
        <Pill key={column.name} linkKey={null} open={openKey === `computed:${String(index)}`} onOpen={(anchor) => onOpen({ kind: 'computed', index }, anchor)}>
          <BuilderIcon name="computed" className="text-muted" />
          <Id>{column.name}</Id>
          <Word>{t('builder.computed_pill')}</Word>
        </Pill>
      ))}
      <AddButton onOpen={(anchor) => onOpen({ kind: 'computed', index: null }, anchor)}>{t('builder.computed_add')}</AddButton>
    </Pills>
  );
}

/** "البيانات": the table, its joins, the computed columns, and the columns shown when there is no summary. */
export function StepData({ openKey, onOpen, missing }: StepProps) {
  const { def, schema, limited } = useBuilderEnv();
  const suggestions = suggestJoins(def, schema);
  const tables = new Set([def.table, ...def.joins.map((join) => join.table)]);
  const available = schema.tables.reduce((sum, table) => sum + (tables.has(table.name) ? table.columns.length : 0), def.computed.length);
  const badKeys = new Set(missing.map((item) => sourceKey(item.source)));
  const canJoin = schema.tables.some((table) => !tables.has(table.name));
  const noKeys = canJoin && !def.source && suggestions.length === 0 && def.joins.length === 0;
  return (
    <>
      <StepSection title="builder.step.data" stage="source">
        <BaseTable openKey={openKey} onOpen={onOpen} bad={badKeys.has('table')} />
        {canJoin && (
          <Pills>
            <AddButton icon="link" onOpen={(anchor) => onOpen({ kind: 'join-add' }, anchor)}>
              {t('builder.join_add')}
              {suggestions.length > 0 && <span className="text-muted">({t('builder.join_count').replace('{count}', String(suggestions.length))})</span>}
              <Icon name="chevronDown" size={16} />
            </AddButton>
          </Pills>
        )}
        {!limited && <ComputedColumns openKey={openKey} onOpen={onOpen} />}
        {noKeys && (
          <Hint>
            {t('builder.no_fk_before')} <Id>{def.table}</Id> {t('builder.no_fk_after')}
          </Hint>
        )}
        {!hasSummary(def) && (
          <Pills>
            <Pill linkKey={def.columns.length === 0 ? 'table' : 'column:0'} open={openKey === 'columns'} onOpen={(anchor) => onOpen({ kind: 'columns' }, anchor)}>
              <Word>{t('builder.columns_title')}</Word> {rowColumnsText(def.columns.length, available)}
            </Pill>
          </Pills>
        )}
        <MissingNotes missing={missing} kinds={['table', 'join', 'column']} />
      </StepSection>
      {def.joins.map((join, index) => (
        <JoinRow key={join.table} index={index} openKey={openKey} onOpen={onOpen} bad={badKeys.has(`join:${String(index)}`)} />
      ))}
    </>
  );
}

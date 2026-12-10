import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import { useBuilderEnv, useLink } from './BuilderContext';
import { BuilderIcon } from './builderIcons';
import { hasSummary } from './defOps';
import { joinDirection } from './joinDirection';
import { JoinSentence } from './JoinSentence';
import { suggestJoins } from './joinSuggestions';
import type { Missing } from './missing';
import { sourceKey } from './missing';
import { MissingNotes } from './MissingNotes';
import { AddButton, Pill, Word } from './Pill';
import type { OpenPanel } from './panelState';
import { Pills, StepSection } from './StepSection';
import { Hint, Id, TableName } from './ui';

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
      className={`flex min-h-9 w-full items-center gap-2 rounded-sm border bg-bg px-2.5 text-start text-control transition-colors duration-150 ease-standard hover:border-seam-strong hover:bg-panel-2 aria-expanded:border-accent aria-expanded:shadow-[inset_0_0_0_1px_var(--color-accent)] max-phone:min-h-11 ${row.frame}`}
    >
      <Icon name="table" size={14} className="text-muted" />
      <TableName table={def.table} struck={bad} />
      {bad ? (
        <span className="ms-auto text-label text-down">{t('builder.gone')}</span>
      ) : (
        <span dir="ltr" className="ms-auto font-mono text-mono-small text-muted">
          {rows === null ? t('builder.view') : formatNumber(rows)}
        </span>
      )}
    </button>
  );
}

/** A joined table as a full-width row: its name and kind, then a sentence on what the join does. */
function JoinRow({ index, openKey, onOpen, bad }: Pick<StepProps, 'openKey' | 'onOpen'> & { index: number; bad: boolean }) {
  const { def, schema } = useBuilderEnv();
  const join = def.joins[index];
  const row = useRowLink(`join:${String(index)}`, bad);
  if (join === undefined) {
    return null;
  }
  const kind = t(join.kind === 'inner' ? 'builder.join_matching' : 'builder.join_kept');
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-expanded={openKey === `join:${String(index)}`}
      onClick={(event) => onOpen({ kind: 'join-edit', index }, event.currentTarget)}
      {...row.handlers}
      className={`flex w-full flex-col items-start gap-0.5 rounded-sm border bg-bg px-2.5 py-1.75 text-start transition-colors duration-150 ease-standard hover:border-seam-strong hover:bg-panel-2 aria-expanded:border-accent aria-expanded:shadow-[inset_0_0_0_1px_var(--color-accent)] max-phone:min-h-11 ${row.frame}`}
    >
      <span className="flex items-center gap-1.5 text-label">
        <Icon name="link" size={14} className="text-muted" />
        <TableName table={join.table} struck={bad} />
        {bad ? <span className="text-down">{t('builder.gone')}</span> : <Word>{kind}</Word>}
      </span>
      <span className="text-label text-ink-2 text-pretty">
        <JoinSentence join={join} direction={joinDirection(join, schema)} />
      </span>
    </button>
  );
}

function rowColumnsText(count: number, all: number): string {
  return count === 0 ? t('builder.columns_all') : t('builder.columns_some').replace('{count}', String(count)).replace('{all}', String(all));
}

/**
 * The computed columns and the way to add one. A computed column is a SQL expression, so someone who writes no SQL
 * sees those the card has, named, and cannot open or add one.
 */
function ComputedColumns({ openKey, onOpen }: Pick<StepProps, 'openKey' | 'onOpen'>) {
  const { def, writesSql } = useBuilderEnv();
  if (!writesSql && def.computed.length === 0) {
    return null;
  }
  return (
    <Pills>
      {def.computed.map((column, index) =>
        writesSql ? (
          <Pill key={column.name} linkKey={null} open={openKey === `computed:${String(index)}`} onOpen={(anchor) => onOpen({ kind: 'computed', index }, anchor)}>
            <BuilderIcon name="computed" className="text-muted" />
            <Id>{column.name}</Id>
            <Word>{t('builder.computed_pill')}</Word>
          </Pill>
        ) : (
          <span key={column.name} className="inline-flex min-h-8 max-w-full flex-wrap items-center gap-x-1.5 rounded-sm border border-seam px-2.5 py-0.75 text-label text-ink">
            <BuilderIcon name="computed" className="text-muted" />
            <Id>{column.name}</Id>
            <Word>{t('build.computed_admin')}</Word>
          </span>
        ),
      )}
      {writesSql && <AddButton onOpen={(anchor) => onOpen({ kind: 'computed', index: null }, anchor)}>{t('builder.computed_add')}</AddButton>}
    </Pills>
  );
}

/** "البيانات": the table, its joins, the computed columns, and the columns shown when there is no summary. */
export function StepData({ openKey, onOpen, missing }: StepProps) {
  const { def, schema } = useBuilderEnv();
  const suggestions = suggestJoins(def, schema);
  const baseColumns = schema.tables.find((table) => table.name === def.table)?.columns.length ?? 0;
  const badKeys = new Set(missing.map((item) => sourceKey(item.source)));
  const noKeys = suggestions.length === 0 && def.joins.length === 0;
  return (
    <StepSection title="builder.step.data">
      <BaseTable openKey={openKey} onOpen={onOpen} bad={badKeys.has('table')} />
      {def.joins.map((join, index) => (
        <JoinRow key={join.table} index={index} openKey={openKey} onOpen={onOpen} bad={badKeys.has(`join:${String(index)}`)} />
      ))}
      <Pills>
        <AddButton icon="link" onOpen={(anchor) => onOpen({ kind: 'join-add' }, anchor)}>
          {t('builder.join_add')}
          {suggestions.length > 0 && <span className="text-muted">({t('builder.join_count').replace('{count}', String(suggestions.length))})</span>}
        </AddButton>
      </Pills>
      <ComputedColumns openKey={openKey} onOpen={onOpen} />
      {noKeys && (
        <Hint>
          {t('builder.no_fk_before')} <Id>{def.table}</Id> {t('builder.no_fk_after')}
        </Hint>
      )}
      {!hasSummary(def) && (
        <Pills>
          <Pill linkKey={def.columns.length === 0 ? 'table' : 'column:0'} open={openKey === 'columns'} onOpen={(anchor) => onOpen({ kind: 'columns' }, anchor)}>
            <Word>{t('builder.columns_title')}</Word> {rowColumnsText(def.columns.length, baseColumns)}
          </Pill>
        </Pills>
      )}
      <MissingNotes missing={missing} kinds={['table', 'join', 'column']} />
    </StepSection>
  );
}

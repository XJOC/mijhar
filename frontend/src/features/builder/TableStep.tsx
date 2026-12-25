import type { ReactNode } from 'react';

import type { JoinKind } from '../../api/builder';
import { Icon } from '../../components/icons';
import { plural, t, type MessageKey } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import { useBuilderEnv } from './BuilderContext';
import { BuilderIcon } from './builderIcons';
import { hasSummary } from './defOps';
import type { Missing } from './missing';
import { MissingNotes } from './MissingNotes';
import type { PanelState } from './panelState';
import { Pill, StillPill } from './Pill';
import type { StepProps } from './QuestionSteps';
import { RepeatWarning } from './RepeatWarning';
import { Pills, Step } from './Step';
import { useStepsFace } from './stepsFace';
import { TableName } from './ui';

const ACTION =
  'inline-flex min-h-option items-center gap-1.75 rounded-sm px-2 text-label text-ink-2 hover:bg-nav-hover hover:text-ink';

/** An icon and its word inside a pill. */
function Face({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return <span className="flex items-center gap-2">{icon}<span className="min-w-0 wrap-anywhere">{children}</span></span>;
}

/** What is added to the table now and then: another table's columns, or one worked out from its own. */
function TableActions({ onOpen }: Pick<StepProps, 'onOpen'>) {
  const { def, schema, limited } = useBuilderEnv();
  const used = new Set([def.table, ...def.joins.map((join) => join.table)]);
  const canJoin = schema.tables.some((table) => !used.has(table.name));
  if (limited && !canJoin) return null;
  const action = (state: PanelState, icon: ReactNode, words: string) => (
    <button type="button" data-add={state.kind === 'join-add' || undefined} aria-haspopup="dialog" onClick={(event) => onOpen(state, event.currentTarget)} className={ACTION}>{icon}{words}</button>
  );
  return (
    <div className="-mx-2 flex flex-wrap gap-x-1">
      {canJoin && action({ kind: 'join-add' }, <Icon name="link" size={16} />, t('shelf.join_add'))}
      {!limited && action({ kind: 'computed', index: null }, <Icon name="plus" size={16} />, t('builder.computed_add'))}
    </div>
  );
}

// One that keeps every row says nothing. The others leave rows out, which nobody would guess from the answer.
const KEPT: Record<JoinKind, MessageKey | null> = { left: null, inner: 'builder.join_hits', right_outer: 'builder.keep_right' };

const isGone = (missing: readonly Missing[], kind: 'table' | 'column') => missing.some((item) => item.source.kind === kind);

/** What the question reads: its table and which of its columns, the tables tied to it, and the columns written for it. */
export function TableStep({ openKey, onOpen, missing, database }: StepProps & { database?: ReactNode }) {
  const { def, limited } = useBuilderEnv();
  // Which columns show is a matter of the answer, like its order.
  const asking = useStepsFace();
  const pill = (key: string, state: PanelState, face: ReactNode, bad: boolean, linkKey: string | null = key) => (
    <Pill key={key} select linkKey={linkKey} open={openKey === key} bad={bad} onOpen={(anchor) => onOpen(state, anchor)}>{face}</Pill>
  );
  const columns = def.columns.length === 0 ? t('shelf.all_columns') : plural('desk.columns', def.columns.length, formatNumber(def.columns.length));
  return (
    <Step name="table" foot={<TableActions onOpen={onOpen} />}>
      <Pills>
        {database}
        {/* A later stage reads the answer of the one before it, which is no table to change. */}
        {def.source
          ? <StillPill>{t('builder.stage_source')}</StillPill>
          : pill('table', { kind: 'table' }, <Face icon={<Icon name="table" className="max-phone:hidden" />}><TableName table={def.table} struck={isGone(missing, 'table')} /></Face>, isGone(missing, 'table'))}
        {!asking && !hasSummary(def) && pill('columns', { kind: 'columns' }, columns, isGone(missing, 'column'), null)}
        {def.joins.map((join, index) => {
          const bad = missing.some(({ source }) => source.kind === 'join' && source.index === index);
          const kept = KEPT[join.kind];
          const face = <Face icon={<Icon name="link" />}><TableName table={join.table} struck={bad} />{kept && `: ${t(kept)}`}</Face>;
          return pill(`join:${String(index)}`, { kind: 'join-edit', index }, face, bad);
        })}
        {def.computed.map((column, index) => {
          const key = `computed:${String(index)}`;
          const face = <Face icon={<BuilderIcon name="computed" size={18} />}><bdi>{column.name}</bdi></Face>;
          // Its expression is SQL, which not everyone may write.
          return limited ? <StillPill key={key}>{face}</StillPill> : pill(key, { kind: 'computed', index }, face, false, null);
        })}
      </Pills>
      {def.joins.map((join, index) => <RepeatWarning key={join.table} index={index} />)}
      <MissingNotes missing={missing} kinds={['table', 'join', 'column']} />
    </Step>
  );
}

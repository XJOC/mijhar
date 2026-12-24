import { useState } from 'react';
import { Button } from '../../components/Button';
import type { ShelfColumn } from './columnActions';
import { columnInfo } from './columnInfo';
import { hasSummary, withAlternatives } from './defOps';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { sourceKey } from './missing';
import { MissingNotes } from './MissingNotes';
import { AddButton, Pill, Word } from './Pill';
import type { RowsProps } from './QuestionPanel';
import { RowDrop } from './RowDrop';
import { ConditionWords, BreakdownWords, MeasureWords, SortWords } from './PillWords';
import { Pills } from './StepSection';
import { Hint } from './ui';

interface RowProps extends RowsProps {
  moving: ShelfColumn | null;
}

function ConditionsMode() {
  const { def, onDef } = useBuilderEnv();
  const fixed = def.conditions.filter((c) => !c.op.startsWith('filter')).length;
  if (fixed < 2) return def.conditions.length > 1 ? <Hint>{t('builder.conditions_all')}</Hint> : null;
  return <>
    <select className="h-9 max-w-full rounded-sm border border-seam bg-bg px-2 text-label text-ink max-phone:h-11" aria-label={t('builder.conditions_mode')}
      value={def.any_of ? 'any' : 'all'} onChange={(event) => onDef?.(withAlternatives(def, event.target.value === 'any'))}>
      <option value="all">{t('builder.conditions_all')}</option>
      <option value="any">{t('builder.conditions_any')}</option>
    </select>
    {fixed < def.conditions.length && <Hint>{t('builder.filter_note')}</Hint>}
  </>;
}

export function ConditionRow({ openKey, onOpen, missing, moving }: RowProps) {
  const { def } = useBuilderEnv();
  const gone = new Set(missing.map((item) => sourceKey(item.source)));
  return (
    <RowDrop zone="condition" moving={moving} onOpen={onOpen}>
      <Pills>
        {def.conditions.map((condition, index) => {
          const key = `condition:${String(index)}`;
          return (
            <Pill
              key={key}
              linkKey={key}
              open={openKey === key}
              bad={gone.has(key)}
              onOpen={(anchor) => onOpen({ kind: 'cond', index, draft: condition, join: null }, anchor)}
            >
              <ConditionWords condition={condition} gone={gone.has(key)} />
            </Pill>
          );
        })}
        <AddButton another={def.conditions.length > 0} onOpen={(anchor) => onOpen({ kind: 'cond-pick' }, anchor)}>
          {def.conditions.length > 0 ? t('builder.condition_another') : t('builder.condition_add')}
        </AddButton>
      </Pills>
      <MissingNotes missing={missing} kinds={['condition']} />
      <ConditionsMode />
    </RowDrop>
  );
}

function Ranges() {
  const { def, onDef } = useBuilderEnv();
  const [width, setWidth] = useState(String(def.bin_width ?? 10));
  const valid = /^\d+$/.test(width) && Number(width) >= 1 && Number(width) <= 1e9;
  const save = () => { if (valid) onDef?.({ ...def, bin_width: Number(width) }); };
  return <div className="flex flex-wrap items-center gap-2">
    <label className="flex items-center gap-2">{t('builder.bin_size')}
      <input className="h-field w-24 rounded-sm border border-seam bg-bg px-2" dir="ltr" value={width} inputMode="numeric"
        aria-invalid={!valid} onChange={(event) => setWidth(event.target.value)}
        onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); save(); } }} />
    </label>
    <Button disabled={!valid || def.bin_width === Number(width)} onClick={save}>{t('builder.done')}</Button>
    {def.bin_width && <Button onClick={() => { const next = { ...def }; delete next.bin_width; onDef?.(next); }}>{t('builder.remove')}</Button>}
    <Hint>{t('builder.bin_hint')}</Hint>
  </div>;
}

function SummaryOptions() {
  const { def, schema, onDef } = useBuilderEnv();
  const group = def.breakdowns[0];
  if (!group || def.breakdowns.length !== 1) return null;
  const kind = columnInfo(def, schema, group.column)?.kind;
  const running = def.measures.some((m) => m.fn === 'sum' || m.fn === 'count');
  if (kind !== 'number' && !(kind === 'date' && running)) return null;
  return <details className="rounded-sm border border-seam bg-panel px-2.5 py-2 text-label">
    <summary className="cursor-pointer text-control font-medium">
      {t('builder.advanced_summary')}{def.bin_width && ` · ${t('builder.bin_by')} ${String(def.bin_width)}`}
      {def.running && ` · ${t('builder.cumulative')}`}
    </summary>
    <div className="mt-2 flex flex-col gap-2">
      {kind === 'number' && <Ranges key={JSON.stringify([group, def.bin_width])} />}
      {running && <>
        <label className="flex min-h-9 items-center gap-2">
          <input type="checkbox" checked={!!def.running} onChange={(event) => {
            const next = { ...def };
            if (event.target.checked) next.running = true;
            else delete next.running;
            onDef?.(next);
          }} /> {t('builder.cumulative')}
        </label>
        <Hint>{t('builder.running_hint')}</Hint>
      </>}
    </div>
  </details>;
}

/** The columns shown when nothing is calculated: the answer is the rows as they are. */
function ShownColumns({ openKey, onOpen }: Pick<RowProps, 'openKey' | 'onOpen'>) {
  const { def, schema } = useBuilderEnv();
  const tables = new Set([def.table, ...def.joins.map((join) => join.table)]);
  const all = schema.tables.reduce((sum, table) => sum + (tables.has(table.name) ? table.columns.length : 0), def.computed.length);
  const count = def.columns.length;
  return (
    <Pill linkKey={count === 0 ? 'table' : 'column:0'} open={openKey === 'columns'} onOpen={(anchor) => onOpen({ kind: 'columns' }, anchor)}>
      <Word>{t('builder.columns_title')}</Word>{' '}
      {count === 0 ? t('builder.columns_all') : t('builder.columns_some').replace('{count}', String(count)).replace('{all}', String(all))}
    </Pill>
  );
}

export function MeasureRow({ openKey, onOpen, missing, moving }: RowProps) {
  const { def } = useBuilderEnv();
  const gone = new Set(missing.map((item) => sourceKey(item.source)));
  return (
    <RowDrop zone="measure" moving={moving} onOpen={onOpen}>
      <Pills>
        {!hasSummary(def) && <ShownColumns openKey={openKey} onOpen={onOpen} />}
        {def.measures.map((measure, index) => {
          const key = `measure:${String(index)}`;
          return (
            <Pill key={key} linkKey={key} open={openKey === key} bad={gone.has(key)} onOpen={(anchor) => onOpen({ kind: 'measure', index, draft: measure, join: null }, anchor)}>
              <MeasureWords measure={measure} gone={gone.has(key)} />
            </Pill>
          );
        })}
        <AddButton another={def.measures.length > 0} onOpen={(anchor) => onOpen({ kind: 'measure-fn' }, anchor)}>
          {def.measures.length > 0 ? t('builder.measure_another') : t('builder.measure_add')}
        </AddButton>
      </Pills>
      <MissingNotes missing={missing} kinds={['measure', 'column']} />
    </RowDrop>
  );
}

export function BreakdownRow({ openKey, onOpen, missing, moving }: RowProps) {
  const { def } = useBuilderEnv();
  const gone = new Set(missing.map((item) => sourceKey(item.source)));
  return (
    <RowDrop zone="breakdown" moving={moving} onOpen={onOpen}>
      <Pills>
        {def.breakdowns.map((breakdown, index) => {
          const key = `breakdown:${String(index)}`;
          return (
            <Pill key={key} linkKey={key} open={openKey === key} bad={gone.has(key)} onOpen={(anchor) => onOpen({ kind: 'break', index, draft: breakdown, join: null }, anchor)}>
              <BreakdownWords breakdown={breakdown} gone={gone.has(key)} />
            </Pill>
          );
        })}
        <AddButton another={def.breakdowns.length > 0} onOpen={(anchor) => onOpen({ kind: 'break-pick' }, anchor)}>
          {def.breakdowns.length > 0 ? t('builder.breakdown_another') : t('builder.breakdown_add')}
        </AddButton>
      </Pills>
      <SummaryOptions />
      <MissingNotes missing={missing} kinds={['breakdown']} />
    </RowDrop>
  );
}

/** The sorts, and the limit as the last pill. */
export function SortRow({ openKey, onOpen, missing, moving }: RowProps) {
  const { def } = useBuilderEnv();
  const gone = new Set(missing.map((item) => sourceKey(item.source)));
  const canSort = def.measures.length + def.breakdowns.length > 0 || def.table !== '';
  return (
    <RowDrop zone="sort" moving={moving} onOpen={onOpen}>
      <Pills>
        {def.sort.map((sort, index) => {
          const key = `sort:${String(index)}`;
          return (
            <Pill key={key} linkKey={key} open={openKey === key} bad={gone.has(key)} onOpen={(anchor) => onOpen({ kind: 'sort', index, draft: sort }, anchor)}>
              <SortWords sort={sort} gone={gone.has(key)} />
            </Pill>
          );
        })}
        {canSort && (
          <AddButton another={def.sort.length > 0} onOpen={(anchor) => onOpen({ kind: 'sort', index: null, draft: { by: { result: '' }, dir: 'asc' } }, anchor)}>
            {t('builder.sort_add')}
          </AddButton>
        )}
        <Pill linkKey="limit" open={openKey === 'limit'} onOpen={(anchor) => onOpen({ kind: 'limit' }, anchor)}>
          <span className="text-muted">{t('builder.limit_pill')}</span>{' '}
          {def.limit === null ? t('builder.limit_none') : <span dir="ltr" className="font-figure text-figure-small">{def.limit.toLocaleString('en-US')}</span>}
          {def.limit !== null && <span className="text-muted">{t('builder.limit_rows')}</span>}
        </Pill>
      </Pills>
      <MissingNotes missing={missing} kinds={['sort']} />
    </RowDrop>
  );
}

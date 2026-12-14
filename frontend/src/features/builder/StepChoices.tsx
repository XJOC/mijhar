import { useState } from 'react';
import { Button } from '../../components/Button';
import { columnInfo } from './columnInfo';
import { depth, nextStage } from './stages';
import { withAlternatives } from './defOps';
import { SELECT_CLASS } from './Options';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import type { Missing } from './missing';
import { sourceKey } from './missing';
import { MissingNotes } from './MissingNotes';
import type { OpenPanel } from './panelState';
import { AddButton, Pill } from './Pill';
import { ConditionWords, BreakdownWords, MeasureWords, SortWords } from './PillWords';
import { Pills, StepSection, SubLabel } from './StepSection';
import { Hint } from './ui';

interface StepProps {
  openKey: string | null;
  onOpen: OpenPanel;
  missing: Missing[];
}

function ConditionsMode() {
  const { def, onDef } = useBuilderEnv();
  const fixed = def.conditions.filter((c) => !c.op.startsWith('filter')).length;
  if (fixed < 2) return def.conditions.length > 1 ? <Hint>{t('builder.conditions_all')}</Hint> : null;
  return <>
    <select className={SELECT_CLASS + ' max-w-full sm:max-w-64'} aria-label={t('builder.conditions_mode')}
      value={def.any_of ? 'any' : 'all'} onChange={(event) => onDef?.(withAlternatives(def, event.target.value === 'any'))}>
      <option value="all">{t('builder.conditions_all')}</option>
      <option value="any">{t('builder.conditions_any')}</option>
    </select>
    {fixed < def.conditions.length && <Hint>{t('builder.filter_note')}</Hint>}
  </>;
}

export function StepConditions({ openKey, onOpen, missing }: StepProps) {
  const { def } = useBuilderEnv();
  const gone = new Set(missing.map((item) => sourceKey(item.source)));
  return (
    <StepSection title="builder.step.conditions" stage={def.conditions.length ? 'filter' : undefined}>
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
        <AddButton onOpen={(anchor) => onOpen({ kind: 'cond-pick' }, anchor)}>
          {def.conditions.length > 0 ? t('builder.condition_another') : t('builder.condition_add')}
        </AddButton>
      </Pills>
      <MissingNotes missing={missing} kinds={['condition']} />
      <ConditionsMode />
    </StepSection>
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

/** "التلخيص": what to calculate and what to break it down by. With neither, the card shows rows as they are. */
export function StepSummary({ openKey, onOpen, missing }: StepProps) {
  const { def } = useBuilderEnv();
  const gone = new Set(missing.map((item) => sourceKey(item.source)));
  return (
    <StepSection title="builder.step.summary" stage={def.breakdowns.length + def.measures.length ? 'summary' : undefined}>
      <Pills>
        {def.measures.map((measure, index) => {
          const key = `measure:${String(index)}`;
          return (
            <Pill key={key} linkKey={key} open={openKey === key} bad={gone.has(key)} onOpen={(anchor) => onOpen({ kind: 'measure', index, draft: measure, join: null }, anchor)}>
              <MeasureWords measure={measure} gone={gone.has(key)} />
            </Pill>
          );
        })}
        <AddButton onOpen={(anchor) => onOpen({ kind: 'measure-fn' }, anchor)}>
          {def.measures.length > 0 ? t('builder.measure_another') : t('builder.measure_add')}
        </AddButton>
      </Pills>
      <SubLabel>{t('builder.group_by')}</SubLabel>
      <Pills>
        {def.breakdowns.map((breakdown, index) => {
          const key = `breakdown:${String(index)}`;
          return (
            <Pill key={key} linkKey={key} open={openKey === key} bad={gone.has(key)} onOpen={(anchor) => onOpen({ kind: 'break', index, draft: breakdown, join: null }, anchor)}>
              <BreakdownWords breakdown={breakdown} gone={gone.has(key)} />
            </Pill>
          );
        })}
        <AddButton onOpen={(anchor) => onOpen({ kind: 'break-pick' }, anchor)}>
          {def.breakdowns.length > 0 ? t('builder.breakdown_another') : t('builder.breakdown_add')}
        </AddButton>
      </Pills>
      <SummaryOptions />
      <MissingNotes missing={missing} kinds={['measure', 'breakdown']} />
    </StepSection>
  );
}

/** "الترتيب والحد": sort pills and the limit. With no limit a hint says the project's own limit still applies. */
export function StepOrder({ openKey, onOpen, missing }: StepProps) {
  const { def } = useBuilderEnv();
  const gone = new Set(missing.map((item) => sourceKey(item.source)));
  const canSort = def.measures.length + def.breakdowns.length > 0 || def.table !== '';
  return (
    <StepSection title="builder.step.order">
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
          <AddButton
            onOpen={(anchor) => onOpen({ kind: 'sort', index: null, draft: { by: { result: '' }, dir: 'asc' } }, anchor)}
          >
            {t('builder.sort_add')}
          </AddButton>
        )}
        <Pill linkKey="limit" open={openKey === 'limit'} onOpen={(anchor) => onOpen({ kind: 'limit' }, anchor)}>
          <span className="text-muted">{t('builder.limit_pill')}</span>{' '}
          {def.limit === null ? t('builder.limit_none') : <span dir="ltr" className="font-mono text-mono-small">{def.limit.toLocaleString('en-US')}</span>}
          {def.limit !== null && <span className="text-muted">{t('builder.limit_rows')}</span>}
        </Pill>
      </Pills>
      {(!missing.length || def.source) && <StageActions key={def.table} blocked={!!missing.length} />}
      <MissingNotes missing={missing} kinds={['sort']} />
    </StepSection>
  );
}

/** The three steps after the data: conditions, summary, and sort with limit. */
export function StepChoices(props: StepProps) {
  return (
    <>
      <StepConditions {...props} />
      <StepSummary {...props} />
      <StepOrder {...props} />
    </>
  );
}

function StageActions({ blocked }: { blocked: boolean }) {
  const { def, schema, onDef } = useBuilderEnv();
  const [error, setError] = useState(false);
  const previous = def.source;
  const current = depth(def);
  const advance = () => {
    const next = nextStage(def, schema);
    setError(!next);
    if (next) onDef?.(next);
  };
  return <div className="ms-auto flex flex-wrap items-center gap-2 text-label max-phone:ms-0">
    {previous && <>
      <span className="font-medium">{t('builder.stage').replace('{n}', String(current))}</span>
      <Button title={t('builder.previous_hint')} onClick={() => onDef?.(previous)}>{t('builder.previous_stage')}</Button>
    </>}
    {!blocked && current < 5 && <Button onClick={advance}>{t('builder.next_stage')}</Button>}
    {(error || current >= 5) && <span role="status">{t(current >= 5 ? 'builder.stage_limit' : 'builder.stage_invalid')}</span>}
  </div>;
}

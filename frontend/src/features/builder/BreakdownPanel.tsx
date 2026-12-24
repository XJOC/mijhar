import { useState } from 'react';

import type { Bucket, BuilderBreakdown, BuilderDef } from '../../api/builder';
import { inputClass } from '../../components/form';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { columnInfo } from './columnInfo';
import type { ColumnKind } from './columnKind';
import { defaultBreakdownName } from './defaultNames';
import { takenResultNames, type Reading } from './defOps';
import { textProblem } from './fieldProblems';
import { Field, FieldError, FullSegmented, MONO_INPUT } from './Options';
import { Panel, PanelBody, PanelFooter } from './Panel';
import { Hint, RefName } from './ui';

const BUCKETS: Bucket[] = ['day', 'week', 'month', 'quarter', 'year'];

interface Props {
  anchor: HTMLElement | null;
  /** null for a new breakdown. */
  index: number | null;
  initial: BuilderBreakdown;
  onSave: (breakdown: BuilderBreakdown, reading: Reading) => void;
  onRemove?: () => void;
  onBack?: () => void;
  onClose: () => void;
}

/** "عرض النطاق" as it is typed: blank puts each number in a group of its own. */
const isWidth = (text: string) => text === '' || (/^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= 1e9);

/** What a question's only breakdown can be read as: numbers in ranges, and sums or counts that add up as they go. */
function useReading(def: BuilderDef, alone: boolean, kind: ColumnKind) {
  const [width, setWidth] = useState(def.bin_width === undefined ? '' : String(def.bin_width));
  const [running, setRunning] = useState(def.running === true);
  const ranges = alone && kind === 'number';
  const adds = alone && (kind === 'number' || kind === 'date') && def.measures.some((m) => m.fn === 'sum' || m.fn === 'count');
  const fits = !ranges || isWidth(width);
  const reading: Reading = { ...(ranges && width !== '' ? { bin_width: Number(width) } : {}), ...(adds && running ? { running: true } : {}) };
  const fields = (
    <>
      {ranges && (
        <Field label={t('builder.bin_size')} hint={t('builder.bin_hint')}>
          {(id) => <input id={id} value={width} onChange={(event) => setWidth(event.target.value.trim())} dir="ltr" inputMode="numeric" placeholder={t('desk.no_ranges')} aria-invalid={!fits} className={inputClass} />}
        </Field>
      )}
      {adds && (
        <div className="px-3">
          <label className="flex min-h-field cursor-pointer items-center gap-3 text-control">
            <input type="checkbox" checked={running} onChange={(event) => setRunning(event.target.checked)} className="size-4.5 accent-accent" />
            {t('builder.cumulative')}
          </label>
          <Hint>{t('builder.running_hint')}</Hint>
        </div>
      )}
    </>
  );
  return { reading, fits, fields };
}

/** The five periods a date is read by. */
function Periods({ value, onChange }: { value: Bucket; onChange: (bucket: Bucket) => void }) {
  return (
    <>
      <p className="px-3 text-label text-muted">{t('builder.bucket_label')}</p>
      <FullSegmented label={t('builder.bucket_label')} value={value} options={BUCKETS.map((bucket) => ({ value: bucket, label: t(`builder.bucket.${bucket}`) }))} onChange={onChange} />
      <p className="px-3 text-label text-muted">{t('builder.week_starts')}</p>
    </>
  );
}

/** A breakdown by a column, or by a date at one of five periods (the week starts on Sunday). */
export function BreakdownPanel({ anchor, index, initial, onSave, onRemove, onBack, onClose }: Props) {
  const env = useBuilderEnv();
  const [draft, setDraft] = useState<BuilderBreakdown>(initial);
  const [named, setNamed] = useState(index !== null);
  const kind = columnInfo(env.def, env.schema, draft.column)?.kind ?? 'other';
  const alone = env.def.breakdowns.length === (index === null ? 0 : 1);
  const { reading, fits, fields } = useReading(env.def, alone, kind);
  const taken = takenResultNames(env.def, index === null ? {} : { breakdown: index });
  const problem = taken.includes(draft.as) ? 'builder.err.duplicate' : textProblem('name', draft.as);
  const setBucket = (bucket: Bucket) => {
    const next = { ...draft, bucket };
    setDraft(named ? next : { ...next, as: defaultBreakdownName(next, taken) });
  };
  const ready = problem === null && fits;
  const done = () => ready && onSave(draft, reading);
  return (
    <Panel
      title={
        <>
          {t('builder.breakdown_by')} <RefName column={draft.column} />
        </>
      }
      anchor={anchor}
      onClose={onClose}
      onDone={done}
      {...(onBack === undefined ? {} : { onBack })}
    >
      <PanelBody>
        {kind === 'date' && <Periods value={draft.bucket ?? 'month'} onChange={setBucket} />}
        {fields}
        <Field label={t('builder.result_name')} hint={t('builder.result_name_hint')}>
          {(id) => (
            <input
              id={id}
              value={draft.as}
              onChange={(event) => {
                setNamed(true);
                setDraft({ ...draft, as: event.target.value });
              }}
              spellCheck={false}
              aria-invalid={problem !== null}
              className={MONO_INPUT}
            />
          )}
        </Field>
        {problem !== null && <FieldError>{t(problem)}</FieldError>}
      </PanelBody>
      <PanelFooter {...(onRemove === undefined ? {} : { onRemove })} onDone={done} doneDisabled={!ready} />
    </Panel>
  );
}

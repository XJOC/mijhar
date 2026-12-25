import { useState } from 'react';

import type { Bucket, BuilderBreakdown, BuilderDef } from '../../api/builder';
import { inputClass } from '../../components/form';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { columnInfo } from './columnInfo';
import { BUCKETS, defaultBreakdownName } from './defaultNames';
import { takenResultNames, type Reading } from './defOps';
import { Field, FullSegmented } from './Options';
import { breakdownWords } from './outputNames';
import { Panel, PanelBody, PanelFooter } from './Panel';
import { useResultName } from './ResultName';
import { Hint, RefName } from './ui';

interface Props {
  anchor: HTMLElement | null;
  index: number;
  breakdown: BuilderBreakdown;
  onChange: (breakdown: BuilderBreakdown, reading: Reading) => void;
  onRemove: () => void;
  onClose: () => void;
}

/** "عرض النطاق" as it is typed: blank puts each number in a group of its own. */
const isWidth = (text: string) => text === '' || (/^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= 1e9);

const readingOf = ({ bin_width, running }: BuilderDef): Reading => ({ ...(bin_width === undefined ? {} : { bin_width }), ...(running === true ? { running } : {}) });

/** The five periods a date is read by. */
function Periods({ value, onChange }: { value: Bucket; onChange: (bucket: Bucket) => void }) {
  return (
    <>
      <p className="px-3 text-label text-muted">{t('builder.bucket_label')}</p>
      <FullSegmented label={t('builder.bucket_label')} value={value} options={BUCKETS.map((bucket) => ({ value: bucket, label: t(`builder.bucket.${bucket}`) }))} onChange={onChange} />
      {value === 'week' && <p className="px-3 text-label text-muted">{t('builder.week_starts')}</p>}
    </>
  );
}

/** Numbers in ranges as wide as this. */
function RangeWidth({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  return (
    <Field label={t('builder.bin_size')} hint={t('builder.bin_hint')}>
      {(id) => <input id={id} value={value} onChange={(event) => onChange(event.target.value.trim())} dir="ltr" inputMode="numeric" placeholder={t('desk.no_ranges')} aria-invalid={!isWidth(value)} className={inputClass} />}
    </Field>
  );
}

/** Sums and counts that add up as they go. */
function Running({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="px-3">
      <label className="flex min-h-field cursor-pointer items-center gap-3 text-control">
        <input type="checkbox" checked={on} onChange={(event) => onChange(event.target.checked)} className="size-4.5 accent-accent" />
        {t('builder.cumulative')}
      </label>
      {on && <Hint>{t('builder.running_hint')}</Hint>}
    </div>
  );
}

/**
 * A breakdown by a column, or by a date at one of five periods (the week starts on Sunday). The period and the running
 * total change the answer as they are picked. A question's only breakdown can also be read in ranges, or added up.
 */
export function BreakdownPanel({ anchor, index, breakdown, onChange, onRemove, onClose }: Props) {
  const env = useBuilderEnv();
  const { def } = env;
  const taken = takenResultNames(def, { breakdown: index });
  const name = useResultName(breakdown, breakdownWords(breakdown, env.labels), taken);
  const [width, setWidth] = useState(def.bin_width === undefined ? '' : String(def.bin_width));
  const kind = columnInfo(def, env.schema, breakdown.column)?.kind ?? 'other';
  const alone = def.breakdowns.length === 1;
  const ranges = alone && kind === 'number';
  const adds = alone && (kind === 'number' || kind === 'date') && def.measures.some((m) => m.fn === 'sum' || m.fn === 'count');
  const reading = readingOf(def);
  const ready = name.ready && (!ranges || isWidth(width));
  const pickPeriod = (bucket: Bucket) => {
    const next = { ...breakdown, bucket };
    onChange({ ...next, as: name.standing(defaultBreakdownName(next, taken)) }, reading);
  };
  const done = () => {
    if (!ready) return;
    const typed = ranges ? readingOf({ ...def, bin_width: width === '' ? undefined : Number(width) }) : reading;
    onChange({ ...breakdown, as: name.toSave(defaultBreakdownName(breakdown, taken)) }, typed);
    onClose();
  };
  return (
    <Panel
      title={
        <>
          {t('builder.breakdown_by')} <RefName column={breakdown.column} />
        </>
      }
      anchor={anchor}
      onClose={onClose}
      onDone={done}
    >
      <PanelBody>
        {kind === 'date' && <Periods value={breakdown.bucket ?? 'month'} onChange={pickPeriod} />}
        {ranges && <RangeWidth value={width} onChange={setWidth} />}
        {adds && <Running on={def.running === true} onChange={(running) => onChange(breakdown, readingOf({ ...def, running }))} />}
        {name.field}
      </PanelBody>
      <PanelFooter onRemove={onRemove} onDone={done} doneDisabled={!ready} />
    </Panel>
  );
}

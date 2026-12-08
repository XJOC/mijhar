import { t } from '../../i18n';
import { ColumnChecks, HEADING } from './columnControls';
import { BetterField, NumberField } from './fieldControls';
import { valueColumns } from './previewInput';
import { DEFAULT_RANGE, setBetter } from './typeConfig';
import type { TypeColumnsProps } from './typeColumns';

/** The value column, the range, the two boundaries that cut it into three bands, and which way is better. */
export function GaugeColumns({ visual, result, label, onVisual }: TypeColumnsProps) {
  const range = visual.range ?? DEFAULT_RANGE;
  const [low, high] = range.cuts;
  const setRange = (next: Partial<typeof range>) => onVisual({ ...visual, range: { ...range, ...next } });
  return (
    <>
      <ColumnChecks legend="editor.value_column" single options={valueColumns(result, visual.y)} picked={visual.y} label={label} onToggle={(column) => onVisual({ ...visual, y: [column] })} />
      <h2 className={`${HEADING} mt-1.5`}>{t('editor.range')}</h2>
      <div className="grid grid-cols-2 gap-2">
        <NumberField label="editor.range_from" value={range.min} onChange={(min) => setRange({ min })} />
        <NumberField label="editor.range_to" value={range.max} onChange={(max) => setRange({ max })} />
      </div>
      <h2 className={`${HEADING} mt-1.5`}>{t('editor.bands')}</h2>
      <div className="grid grid-cols-2 gap-2">
        <NumberField label="editor.band_mid_from" value={low} onChange={(value) => setRange({ cuts: [value, high] })} />
        <NumberField label="editor.band_good_from" value={high} onChange={(value) => setRange({ cuts: [low, value] })} />
      </div>
      <BetterField value={visual.better ?? 'up'} onChange={(better) => onVisual(setBetter(visual, better))} />
    </>
  );
}

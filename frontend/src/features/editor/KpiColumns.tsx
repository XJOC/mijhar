import type { KpiMode, QueryResult } from '../../api/types';
import { t } from '../../i18n';
import { Amounts, AxisSelect, ColumnChecks, HEADING, HINT } from './columnControls';
import { BetterField, ChoiceSegmented } from './fieldControls';
import { PeriodSettings } from './PeriodSettings';
import type { PeriodSource } from './periodEditor';
import { valueColumns, xColumns } from './previewInput';
import { setBetter, setKpiMode } from './typeConfig';
import type { TypeColumnsProps } from './typeColumns';

const MODES = [
  { value: 'single', label: 'editor.kpi_single' },
  { value: 'series', label: 'editor.kpi_series' },
] as const;

type Props = Omit<TypeColumnsProps, 'result'> & { result: QueryResult | null; periodSource?: PeriodSource };

function SeriesColumns({ visual, result, label, onVisual }: TypeColumnsProps) {
  return (
    <>
      <AxisSelect title="editor.date_column" value={visual.x} options={xColumns(result.columns, visual)} label={label} onChange={(x) => onVisual({ ...visual, x })} />
      <ColumnChecks
        legend="editor.value_column"
        single
        options={valueColumns(result, visual.y)}
        picked={visual.y}
        label={label}
        onToggle={(column) => onVisual({ ...visual, y: [column] })}
      >
        <p className={HINT}>{t('editor.kpi_series_hint')}</p>
      </ColumnChecks>
    </>
  );
}

export function KpiColumns({ visual, result, label, onVisual, periodSource }: Props) {
  const mode: KpiMode = visual.kpi_mode ?? 'single';
  if (visual.period && !periodSource) return <p className="text-control text-ink-2">{t('timeEditor.unavailable')}</p>;
  return (
    <div className="flex min-w-0 flex-col gap-2 [&_button]:h-auto [&_button]:min-h-11 [&_button]:whitespace-normal [&_select]:min-h-11 [&_label:has(input)]:min-h-11">
      <h2 className={HEADING}>{t('editor.kpi_reads')}</h2>
      <ChoiceSegmented label={t('editor.kpi_reads')} value={mode} options={MODES} onChange={(next) => onVisual(setKpiMode(visual, next))} />
      {mode === 'single' ? (
        <p className={HINT}>{t('kpi.columns')}</p>
      ) : (
        <>
          {periodSource && <PeriodSettings visual={visual} source={periodSource} result={result} onVisual={onVisual} />}
          {!visual.period && result && <SeriesColumns visual={visual} result={result} label={label} onVisual={onVisual} />}
          <BetterField value={visual.better ?? 'up'} onChange={(better) => onVisual(setBetter(visual, better))} />
        </>
      )}
      {!visual.period && !result && <p className={HINT}>{t('editor.columns_need_run')}</p>}
      {!visual.period && result && <Amounts result={result} visual={visual} label={label} onVisual={onVisual} />}
    </div>
  );
}

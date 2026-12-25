import type { ChartType } from '../../api/types';
import { t } from '../../i18n';
import { AxisSelect, HEADING, HINT } from './columnControls';
import { ChoiceSegmented, NumberField } from './fieldControls';
import { canSplit, canStack, withPlot } from './plotSettings';
import type { TypeColumnsProps } from './typeColumns';

const STACKS = [
  { value: 'none', label: 'editor.stack_none' },
  { value: 'stacked', label: 'editor.stack_amounts' },
  { value: 'percent', label: 'editor.stack_shares' },
] as const;

/** A second column whose values are the series, how they stand together, and a goal. Each shows only where the card can use it. */
export function PlotOptions({ type, visual, result, label, onVisual }: TypeColumnsProps & { type: ChartType }) {
  const stacks = canStack(type, visual);
  const goal = visual.goal && 'value' in visual.goal ? visual.goal.value : '';
  return (
    <>
      {canSplit(type, visual) && (
        <AxisSelect
          title="editor.split"
          value={visual.col_col ?? null}
          options={result.columns.filter((name) => name !== visual.x && !visual.y.includes(name))}
          label={label}
          onChange={(name) => onVisual(withPlot(visual, { col_col: name ?? undefined }))}
        />
      )}
      {stacks && (
        <>
          <h2 className={`${HEADING} mt-1.5`}>{t('editor.stack')}</h2>
          <ChoiceSegmented
            label={t('editor.stack')}
            value={visual.stack ?? 'none'}
            options={STACKS}
            onChange={(stack) => onVisual(withPlot(visual, { stack: stack === 'none' ? undefined : stack }))}
          />
        </>
      )}
      {!(stacks && visual.stack === 'percent') && (
        <>
          <NumberField label="editor.goal_line" value={goal} onChange={(value) => onVisual(withPlot(visual, { goal: value.trim() === '' ? undefined : { value: value.trim() } }))} />
          <p className={HINT}>{t('editor.goal_line_hint')}</p>
        </>
      )}
    </>
  );
}

import { useId } from 'react';

import type { Goal } from '../../api/types';
import { t } from '../../i18n';
import { Amounts, ColumnChecks, HEADING, nameFace, SETTINGS_SELECT } from './columnControls';
import { BetterField, ChoiceSegmented, NumberField } from './fieldControls';
import { valueColumns } from './previewInput';
import { setBetter } from './typeConfig';
import type { TypeColumnsProps } from './typeColumns';

const GOALS = [
  { value: 'fixed', label: 'editor.goal_fixed' },
  { value: 'column', label: 'editor.goal_column' },
] as const;

function GoalColumn({ goal, options, label, onChange }: { goal: { column: string }; options: readonly string[]; label: (column: string) => string; onChange: (goal: Goal) => void }) {
  const id = useId();
  return (
    <>
      <label htmlFor={id} className="sr-only">
        {t('editor.goal_column_label')}
      </label>
      <select id={id} value={goal.column} onChange={(event) => onChange({ column: event.target.value })} className={`${SETTINGS_SELECT} ${nameFace(goal.column, label(goal.column))}`}>
        <option value="">–</option>
        {options.map((column) => (
          <option key={column} value={column}>
            {label(column)}
          </option>
        ))}
      </select>
    </>
  );
}

/** The value column, the goal (a number or a column of the same row), and which way is better. */
export function ProgressColumns({ visual, result, label, onVisual }: TypeColumnsProps) {
  const goal = visual.goal;
  const byColumn = goal !== undefined && 'column' in goal;
  const numeric = valueColumns(result, byColumn ? [goal.column] : []);
  const other = numeric.find((column) => !visual.y.includes(column)) ?? '';
  const setGoal = (next: Goal) => onVisual({ ...visual, goal: next });
  return (
    <>
      <ColumnChecks legend="editor.value_column" single options={valueColumns(result, visual.y)} picked={visual.y} label={label} onToggle={(column) => onVisual({ ...visual, y: [column] })} />
      <h2 className={`${HEADING} mt-1.5`}>{t('editor.goal')}</h2>
      <ChoiceSegmented
        label={t('editor.goal')}
        value={byColumn ? 'column' : 'fixed'}
        options={GOALS}
        onChange={(mode) => setGoal(mode === 'column' ? { column: other } : { value: '' })}
      />
      {byColumn ? (
        <GoalColumn goal={goal} options={numeric} label={label} onChange={setGoal} />
      ) : (
        <NumberField label="editor.goal_value" value={goal !== undefined && 'value' in goal ? goal.value : ''} onChange={(value) => setGoal({ value })} />
      )}
      <BetterField value={visual.better ?? 'up'} onChange={(better) => onVisual(setBetter(visual, better))} />
      <Amounts result={result} visual={visual} label={label} onVisual={onVisual} />
    </>
  );
}

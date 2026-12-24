import { useId } from 'react';

import { inputClass } from '../../components/form';
import { t } from '../../i18n';
import { widthLabel } from '../../i18n/list';
import { WIDTHS } from '../dashboards/units';
import { HEIGHT_LABEL } from './layoutInput';
import { HEIGHTS } from './widgetList';

interface SizeSelectProps {
  label: string;
  value: number;
  options: readonly number[];
  /** The word shown for each option; the number itself when left out. */
  optionLabel?: (value: number) => string;
  disabled: boolean;
  onChange: (value: number) => void;
}

/** A labelled list of sizes, such as a card's width in columns or its height in rows. */
function SizeSelect({ label, value, options, optionLabel, disabled, onChange }: SizeSelectProps) {
  const id = useId();
  return (
    <span className="flex items-center gap-2">
      <label htmlFor={id} className="text-label text-ink-2">
        {label}
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        className={`${inputClass} w-auto ${optionLabel === undefined ? 'font-figure text-figure' : ''}`}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {optionLabel === undefined ? option : optionLabel(option)}
          </option>
        ))}
      </select>
    </span>
  );
}

interface CardSizeSelectsProps {
  width: number;
  height: number;
  disabled: boolean;
  onChange: (change: { width: number } | { height: number }) => void;
}

/** Keep an exact size reached by dragging alongside the common proportions. */
export function CardSizeSelects({ width, height, disabled, onChange }: CardSizeSelectsProps) {
  return (
    <>
      <SizeSelect
        label={t('widgets.width')}
        value={width}
        options={WIDTHS.includes(width) ? WIDTHS : [width, ...WIDTHS]}
        optionLabel={widthLabel}
        disabled={disabled}
        onChange={(width) => onChange({ width })}
      />
      <SizeSelect
        label={t('widgets.height')}
        value={height}
        options={HEIGHTS}
        optionLabel={(height) => t(HEIGHT_LABEL[height] ?? 'widgets.height_medium')}
        disabled={disabled}
        onChange={(height) => onChange({ height })}
      />
    </>
  );
}

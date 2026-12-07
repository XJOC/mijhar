import type { KeyboardEvent } from 'react';

import type { DashboardFilter } from '../../api/types';
import { Checkbox, Field, inputClass } from '../../components/form';
import { t } from '../../i18n';
import { textToValues } from './previewInput';

interface FilterValueInputProps {
  filter: DashboardFilter;
  text: string;
  onChange: (text: string) => void;
  /** Enter runs the preview instead of submitting the widget form. */
  onEnter: () => void;
}

/** A trial value for one filter, shaped by its kind, `multiple` and `allowed_values`. */
export function FilterValueInput({ filter, text, onChange, onEnter }: FilterValueInputProps) {
  function enter(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault();
      onEnter();
    }
  }

  if (filter.allowed_values.length > 0 && filter.multiple) {
    const chosen = textToValues(text, true);
    return (
      <fieldset className="flex flex-col gap-1">
        <legend className="text-control font-medium">{filter.label}</legend>
        {filter.allowed_values.map((value) => (
          <Checkbox
            key={value}
            label={value}
            checked={chosen.includes(value)}
            onChange={(on) => onChange(filter.allowed_values.filter((item) => (item === value ? on : chosen.includes(item))).join('\n'))}
          />
        ))}
      </fieldset>
    );
  }
  return (
    <Field label={filter.label} hint={filter.multiple ? t('preview.one_per_line') : undefined}>
      {(props) =>
        filter.allowed_values.length > 0 ? (
          <select {...props} value={text} onChange={(event) => onChange(event.target.value)} onKeyDown={enter} className={inputClass}>
            <option value="">{t('preview.no_value')}</option>
            {filter.allowed_values.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        ) : filter.multiple ? (
          <textarea {...props} rows={2} value={text} onChange={(event) => onChange(event.target.value)} className={inputClass} />
        ) : (
          <input
            {...props}
            type={filter.kind === 'date' ? 'date' : 'text'}
            inputMode={filter.kind === 'number' ? 'decimal' : undefined}
            value={text}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={enter}
            className={inputClass}
          />
        )
      }
    </Field>
  );
}

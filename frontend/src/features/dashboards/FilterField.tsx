import { useState } from 'react';

import type { DashboardFilter } from '../../api/types';
import { Checkbox, Field, inputClass } from '../../components/form';
import { t } from '../../i18n';
import { splitValues } from './filters';

interface FilterFieldProps {
  filter: DashboardFilter;
  value: string[];
  onChange: (value: string[]) => void;
}

// Numbers and dates read left to right even on an Arabic page.
function inputDir(filter: DashboardFilter): 'ltr' | undefined {
  return filter.kind === 'text' ? undefined : 'ltr';
}

function ChoiceList({ filter, value, onChange }: FilterFieldProps) {
  function toggle(choice: string, checked: boolean) {
    const picked = new Set(value);
    if (checked) {
      picked.add(choice);
    } else {
      picked.delete(choice);
    }
    // Kept in the order the admin listed the values, so the URL does not depend on click order.
    onChange(filter.allowed_values.filter((allowed) => picked.has(allowed)));
  }
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 text-control font-medium">{filter.label}</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {filter.allowed_values.map((choice) => (
          <Checkbox
            key={choice}
            label={choice}
            checked={value.includes(choice)}
            onChange={(checked) => toggle(choice, checked)}
          />
        ))}
      </div>
    </fieldset>
  );
}

function ChoiceSelect({ filter, value, onChange }: FilterFieldProps) {
  return (
    <Field label={filter.label}>
      {(props) => (
        <select
          {...props}
          value={value[0] ?? ''}
          onChange={(event) => onChange(event.target.value === '' ? [] : [event.target.value])}
          className={inputClass}
        >
          <option value="">{t('filters.no_value')}</option>
          {filter.allowed_values.map((choice) => (
            <option key={choice} value={choice}>
              {choice}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

/** A multiple filter without a list: one box, values separated by commas. */
function ListInput({ filter, value, onChange }: FilterFieldProps) {
  // The raw text is kept so a trailing comma survives while the user types.
  const [text, setText] = useState(value.join(', '));
  return (
    <Field label={filter.label} hint={t('filters.list_hint')}>
      {(props) => (
        <input
          {...props}
          dir={inputDir(filter)}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            onChange(splitValues(event.target.value));
          }}
          className={inputClass}
        />
      )}
    </Field>
  );
}

function SingleInput({ filter, value, onChange }: FilterFieldProps) {
  return (
    <Field label={filter.label}>
      {(props) => (
        <input
          {...props}
          type={filter.kind}
          dir={inputDir(filter)}
          value={value[0] ?? ''}
          onChange={(event) => onChange([event.target.value])}
          className={inputClass}
        />
      )}
    </Field>
  );
}

/** The input that fits the filter: a list of choices when it has allowed values, else a box for its kind. */
export function FilterField(props: FilterFieldProps) {
  const { filter } = props;
  if (filter.allowed_values.length > 0) {
    return filter.multiple ? <ChoiceList {...props} /> : <ChoiceSelect {...props} />;
  }
  return filter.multiple ? <ListInput {...props} /> : <SingleInput {...props} />;
}

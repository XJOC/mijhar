import { useState, type ReactNode } from 'react';

import type { DashboardFilter } from '../../api/types';
import { Checkbox } from '../../components/form';
import { Icon } from '../../components/icons';
import { Popover } from '../../components/Popover';
import { plural, t } from '../../i18n';
import { formatNumber } from './charts/format';
import { CHIP } from './filterChip';
import { splitValues } from './filters';
import { resolveDate } from './period';

interface FilterFieldProps {
  filter: DashboardFilter;
  value: string[];
  onChange: (value: string[]) => void;
}

const BARE_CONTROL = 'min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-muted';

// Numbers and dates read left to right even on an Arabic page.
function inputDir(filter: DashboardFilter): 'ltr' | undefined {
  return filter.kind === 'text' ? undefined : 'ltr';
}

function Chip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className={`${CHIP} focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`}>
      <span className="text-muted">{label}</span>
      {children}
    </label>
  );
}

function choiceSummary(value: string[]): string {
  if (value.length === 0) {
    return t('filters.all');
  }
  return value.length === 1 ? (value[0] ?? '') : plural('filters.picked', value.length, formatNumber(value.length));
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
    <Popover
      triggerClassName={`${CHIP} hover:bg-panel-2`}
      trigger={
        <>
          <span className="text-muted">{filter.label}</span>
          <span className="truncate">{choiceSummary(value)}</span>
          <Icon name="chevronDown" size={16} className="ms-auto text-muted" />
        </>
      }
    >
      {() => (
        <fieldset className="flex flex-col gap-1 px-2 py-1.5">
          <legend className="sr-only">{filter.label}</legend>
          {filter.allowed_values.map((choice) => (
            <Checkbox key={choice} label={choice} checked={value.includes(choice)} onChange={(checked) => toggle(choice, checked)} />
          ))}
        </fieldset>
      )}
    </Popover>
  );
}

function ChoiceSelect({ filter, value, onChange }: FilterFieldProps) {
  return (
    <Chip label={filter.label}>
      <select
        value={value[0] ?? ''}
        onChange={(event) => onChange(event.target.value === '' ? [] : [event.target.value])}
        className={`${BARE_CONTROL} cursor-pointer appearance-none pe-5`}
      >
        <option value="">{t('filters.all')}</option>
        {filter.allowed_values.map((choice) => (
          <option key={choice} value={choice}>
            {choice}
          </option>
        ))}
      </select>
      <Icon name="chevronDown" size={16} className="pointer-events-none absolute end-2.25 text-muted" />
    </Chip>
  );
}

/** A multiple filter without a list: one box, values separated by commas. */
function ListInput({ filter, value, onChange }: FilterFieldProps) {
  // The raw text is kept so a trailing comma survives while the user types.
  const [draft, setDraft] = useState({ text: value.join(', '), values: value });
  // Cancelling a board draft may restore values without changing the URL or remounting the field.
  if (draft.values.length !== value.length || draft.values.some((part, index) => value[index] !== part)) {
    setDraft({ text: value.join(', '), values: value });
  }
  return (
    <Chip label={filter.label}>
      <input
        dir={inputDir(filter)}
        value={draft.text}
        placeholder={t('filters.list_hint')}
        onChange={(event) => {
          const text = event.target.value;
          const values = splitValues(text);
          setDraft({ text, values });
          onChange(values);
        }}
        className={`${BARE_CONTROL} w-40`}
      />
    </Chip>
  );
}

function SingleInput({ filter, value, onChange }: FilterFieldProps) {
  const first = value[0] ?? '';
  const shown = filter.kind === 'date' && first.startsWith('@') ? resolveDate(first, new Date()) ?? '' : first;
  return (
    <Chip label={filter.label}>
      <input
        type={filter.kind}
        dir={inputDir(filter)}
        value={shown}
        onChange={(event) => onChange([event.target.value])}
        className={`${BARE_CONTROL} w-36 ${filter.kind === 'text' ? '' : 'font-mono text-figure'}`}
      />
    </Chip>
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

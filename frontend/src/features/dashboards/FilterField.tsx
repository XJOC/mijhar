import { useState, type ReactNode } from 'react';

import type { DashboardFilter } from '../../api/types';
import { Button } from '../../components/Button';
import { Checkbox } from '../../components/form';
import { Icon } from '../../components/icons';
import { Popover } from '../../components/Popover';
import { plural, t } from '../../i18n';
import { formatNumber } from './charts/format';
import { ChipWords } from './ChipWords';
import { CHIP_VALUE, FILTER_CHIP, FILTER_PLACE } from './filterChip';
import { splitValues } from './filters';
import { resolveDate } from './period';

interface FilterFieldProps {
  filter: DashboardFilter;
  value: string[];
  onChange: (value: string[]) => void;
}

// On phones the control reaches up under its name, so a touch anywhere in the chip is a touch on it.
const BARE_CONTROL =
  'min-w-0 flex-1 bg-transparent font-semibold text-ink outline-none placeholder:font-normal placeholder:text-muted max-phone:-mt-4.5 max-phone:w-full max-phone:flex-none max-phone:pt-4.5';

// Numbers and dates read left to right even on an Arabic page.
function inputDir(filter: DashboardFilter): 'ltr' | undefined {
  return filter.kind === 'text' ? undefined : 'ltr';
}

function Chip({ label, icon, children }: { label: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <label className={`${FILTER_CHIP} ${FILTER_PLACE} focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`}>
      <ChipWords name={label}>{children}</ChipWords>
      {icon}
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
      sheet
      className={FILTER_PLACE}
      triggerClassName={`${FILTER_CHIP} w-full text-start hover:bg-panel-2`}
      trigger={
        <>
          <ChipWords name={filter.label}>
            <span className={CHIP_VALUE}>{choiceSummary(value)}</span>
          </ChipWords>
          <Icon name="chevronDown" size={16} className="ms-auto text-muted" />
        </>
      }
    >
      {(close) => (
        <>
          <fieldset className="flex flex-col gap-1 px-2 py-1.5 max-phone:max-h-[60vh] max-phone:overflow-auto">
            <legend className="sr-only max-phone:not-sr-only max-phone:pb-1 max-phone:text-label max-phone:text-muted">{filter.label}</legend>
            {filter.allowed_values.map((choice) => (
              <Checkbox key={choice} label={choice} checked={value.includes(choice)} onChange={(checked) => toggle(choice, checked)} />
            ))}
          </fieldset>
          {/* The sheet rises over the page, so it carries the bar's "apply" with it. */}
          <Button
            variant="primary"
            className="mt-1 h-11 w-full phone:hidden"
            onClick={(event) => {
              const form = event.currentTarget.form;
              // Submit before closing: a button that has left the page submits nothing.
              form?.requestSubmit();
              close();
            }}
          >
            {t('filters.apply')}
          </Button>
        </>
      )}
    </Popover>
  );
}

function ChoiceSelect({ filter, value, onChange }: FilterFieldProps) {
  return (
    <Chip label={filter.label} icon={<Icon name="chevronDown" size={16} className="pointer-events-none absolute end-2.25 text-muted" />}>
      <select
        value={value[0] ?? ''}
        onChange={(event) => onChange(event.target.value === '' ? [] : [event.target.value])}
        className={`${BARE_CONTROL} field-sizing-content cursor-pointer appearance-none pe-5`}
      >
        <option value="">{t('filters.all')}</option>
        {filter.allowed_values.map((choice) => (
          <option key={choice} value={choice}>
            {choice}
          </option>
        ))}
      </select>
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
        className={`${BARE_CONTROL} w-36 ${filter.kind === 'text' ? '' : 'font-figure text-figure'}`}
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

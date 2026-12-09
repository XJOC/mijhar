import { Field, inputClass } from '../../components/form';
import { t, type MessageKey } from '../../i18n';
import type { FilterDraft } from './filterInput';

interface RangeToFieldProps {
  draft: FilterDraft;
  /** The names this filter may end a period with, from `rangeChoices`. */
  choices: readonly string[];
  error: MessageKey | undefined;
  onChange: (draft: FilterDraft) => void;
}

/**
 * "Completes a period with": pairs this date filter with another, so the
 * viewer gets one Period chip over the two. Shown for a date filter that has
 * a partner to pick, or that already holds a value, which a failed save may
 * have left behind and which must stay visible to be changed.
 */
export function RangeToField({ draft, choices, error, onChange }: RangeToFieldProps) {
  const current = draft.rangeTo.trim();
  if (draft.kind !== 'date' || (choices.length === 0 && current === '')) {
    return null;
  }
  const names = current === '' || choices.includes(current) ? choices : [current, ...choices];
  return (
    <div className="@min-[560px]:col-span-2">
      <Field label={t('filters.range_to')} hint={t('filters.range_hint')} error={error}>
        {(props) => (
          <select {...props} value={current} onChange={(event) => onChange({ ...draft, rangeTo: event.target.value })} className={`${inputClass} max-w-sm font-mono`} dir="ltr">
            <option value="">{t('filters.range_none')}</option>
            {names.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        )}
      </Field>
    </div>
  );
}

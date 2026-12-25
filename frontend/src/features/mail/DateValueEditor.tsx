import { useId } from 'react';

import { Button } from '../../components/Button';
import { Icon } from '../../components/icons';
import { t, type MessageKey } from '../../i18n';
import { CHIP } from '../dashboards/filterChip';
import { choiceOfPreset, dateValue, describeChoice, MAX_DAYS, parseDateValue, PRESET_IDS, presetOf, relativeFromFixed, type DateChoice, type PresetId } from './relativeDates';

const PRESET_LABEL: Record<PresetId, MessageKey> = {
  none: 'rel.none',
  today: 'rel.preset.today',
  yesterday: 'rel.preset.yesterday',
  days7: 'rel.preset.days7',
  days30: 'rel.preset.days30',
  days90: 'rel.preset.days90',
  month0: 'rel.preset.month0',
  month1: 'rel.preset.month1',
  monthEnd1: 'rel.preset.month_end1',
  days: 'rel.preset.days',
  fixed: 'rel.preset.fixed',
};

const NUMBER_FIELD = 'h-field w-24 rounded-md border border-seam-strong bg-panel px-2.5 font-figure text-figure text-ink hover:border-muted';

interface DateValueEditorProps {
  label: string;
  value: readonly string[];
  /** Today where the server counts days, to turn a fixed date into the days that follow today. */
  today: string;
  onChange: (value: string[]) => void;
}

function CustomDays({ choice, onChange }: { choice: Extract<DateChoice, { kind: 'days' }>; onChange: (next: DateChoice) => void }) {
  const id = useId();
  return (
    <div className="flex items-center gap-2 text-label text-ink-2">
      <label htmlFor={id}>{t('rel.days_label')}</label>
      <input
        id={id}
        type="number"
        min={0}
        max={MAX_DAYS}
        dir="ltr"
        value={choice.n}
        onChange={(event) => onChange({ kind: 'days', n: Math.min(MAX_DAYS, Math.max(0, Math.trunc(Number(event.target.value)) || 0)) })}
        className={NUMBER_FIELD}
      />
    </div>
  );
}

function FixedDate({ choice, today, onChange }: { choice: Extract<DateChoice, { kind: 'fixed' }>; today: string; onChange: (next: DateChoice) => void }) {
  const id = useId();
  const relative = relativeFromFixed(choice.date, today);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2 text-label text-ink-2">
        <label htmlFor={id}>{t('rel.fixed_label')}</label>
        <input id={id} type="date" dir="ltr" value={choice.date} onChange={(event) => onChange({ kind: 'fixed', date: event.target.value })} className={`${NUMBER_FIELD} w-40`} />
        {relative !== null && (
          <Button onClick={() => onChange(relative)}>
            {t('rel.make_relative')}
          </Button>
        )}
      </div>
      <p className="text-label-small text-muted text-pretty">{t('rel.fixed_hint')}</p>
    </div>
  );
}

/**
 * One date filter of an alert. The value is a day count back from today ("قبل 7 أيام"), a month start, or a
 * plain date; the server works the relative ones out at each check, which is why an alert needs them: two fixed
 * dates would watch the same days for ever. There is no ready-made period filter here, only these values.
 */
export function DateValueEditor({ label, value, today, onChange }: DateValueEditorProps) {
  const choice = parseDateValue(value);
  const set = (next: DateChoice) => onChange(dateValue(next));
  return (
    <div className="flex flex-col gap-1.5">
      <label className={`${CHIP} max-phone:flex-none! w-fit focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`}>
        <span className="text-muted">{label}</span>
        <select
          value={presetOf(choice)}
          onChange={(event) => set(choiceOfPreset(event.target.value as PresetId, choice))}
          className="min-w-0 cursor-pointer appearance-none self-stretch bg-transparent pe-5 text-ink outline-none"
        >
          {PRESET_IDS.map((id) => (
            <option key={id} value={id}>
              {t(PRESET_LABEL[id])}
            </option>
          ))}
        </select>
        <Icon name="chevronDown" size={16} className="pointer-events-none absolute end-2.25 text-muted" />
      </label>
      {choice.kind === 'days' && presetOf(choice) === 'days' && <CustomDays choice={choice} onChange={set} />}
      {choice.kind === 'fixed' && <FixedDate choice={choice} today={today} onChange={set} />}
      {(choice.kind === 'days' || choice.kind === 'months' || choice.kind === 'monthEnds') && (
        <p className="text-label-small text-muted">
          {describeChoice(choice)}. {t('rel.relative_hint')}
        </p>
      )}
    </div>
  );
}

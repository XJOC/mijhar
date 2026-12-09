import { Field, inputClass } from '../../../components/form';
import { t } from '../../../i18n';
import { hourLabel, nextChecks, whenAt } from '../../mail/alertTime';
import { fillLtr } from '../../mail/fillLtr';
import type { AlertDraft } from './alertDraft';
import { Group, Hint, SegmentedField } from './GroupShell';

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const SHOWN_CHECKS = 3;

interface ScheduleGroupProps {
  draft: AlertDraft;
  now: Date;
  offset: string;
  onChange: (patch: Partial<AlertDraft>) => void;
}

/** "الفحص والتكرار": every hour or once a day, the next three checks, and whether it repeats while the condition holds. */
export function ScheduleGroup({ draft, now, offset, onChange }: ScheduleGroupProps) {
  const upcoming = nextChecks(draft.frequency, draft.frequency === 'daily' ? draft.hour : null, now, offset, SHOWN_CHECKS);
  return (
    <Group title={t('alert.group_schedule')}>
      <SegmentedField
        label={t('alert.group_schedule')}
        value={draft.frequency}
        options={['hourly', 'daily'] as const}
        optionLabel={(value) => t(value === 'hourly' ? 'alert.freq_hourly' : 'alert.freq_daily')}
        onChange={(frequency) => onChange({ frequency })}
      />
      {draft.frequency === 'daily' && (
        <Field label={t('alert.hour')}>
          {(props) => (
            <select {...props} value={draft.hour} onChange={(event) => onChange({ hour: Number(event.target.value) })} className={inputClass}>
              {HOURS.map((hour) => (
                <option key={hour} value={hour}>
                  {hourLabel(hour)}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      <Hint>{fillLtr(t('alert.hint_zone'), { offset })}</Hint>
      <div className="flex flex-col gap-1">
        <span className="text-label font-medium text-ink-2">{t('alert.next_checks')}</span>
        <ol className="flex flex-col gap-0.5 text-label text-muted">
          {upcoming.map((at) => (
            <li key={at.getTime()}>{whenAt(at, now, offset)}</li>
          ))}
        </ol>
      </div>
      <SegmentedField
        label={t('alert.when_holds')}
        value={draft.repeat}
        options={['once', 'daily'] as const}
        optionLabel={(value) => t(value === 'once' ? 'alert.repeat_once_choice' : 'alert.repeat_daily_choice')}
        onChange={(repeat) => onChange({ repeat })}
      />
      <span className="-mt-1.5 text-label font-medium text-ink-2">{t('alert.when_holds')}</span>
      <Hint>{t(draft.repeat === 'once' ? 'alert.hint_once' : 'alert.hint_daily')}</Hint>
    </Group>
  );
}

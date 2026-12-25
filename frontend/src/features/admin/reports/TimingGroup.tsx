import { Field, inputClass } from '../../../components/form';
import { t } from '../../../i18n';
import { hourLabel, whenAt, withWhen } from '../../mail/alertTime';
import { fillLtr } from '../../mail/fillLtr';
import { Group, Hint, SegmentedField } from '../alerts/GroupShell';
import { daysFor, type ReportDraft } from './reportDraft';
import { dayName, nextSends, WEEKDAYS, zoneDay } from './schedule';

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const MONTH_DAYS = Array.from({ length: 28 }, (_, index) => index + 1);
const SHOWN_SENDS = 3;

const DAY_TOGGLE =
  'h-control rounded-sm border border-seam-strong bg-panel text-label text-ink-2 transition-colors duration-150 ease-standard hover:border-muted hover:text-ink aria-pressed:border-accent aria-pressed:bg-accent-wash aria-pressed:font-medium aria-pressed:text-ink';

/** Any number of days for a daily report, one for a weekly one. */
function DayToggles({ draft, onDays }: { draft: ReportDraft; onDays: (days: number[]) => void }) {
  const toggle = (day: number) => {
    if (draft.cadence === 'weekly') {
      onDays([day]);
    } else {
      onDays(draft.weekdays.includes(day) ? draft.weekdays.filter((other) => other !== day) : [...draft.weekdays, day].sort((a, b) => a - b));
    }
  };
  return (
    <div role="group" aria-label={t(draft.cadence === 'weekly' ? 'report.day_label' : 'report.days_label')} className="grid grid-cols-4 gap-1 max-[400px]:grid-cols-3">
      {WEEKDAYS.map((day) => (
        <button key={day} type="button" aria-pressed={draft.weekdays.includes(day)} onClick={() => toggle(day)} className={DAY_TOGGLE}>
          {dayName(day)}
        </button>
      ))}
    </div>
  );
}

interface TimingGroupProps {
  draft: ReportDraft;
  now: Date;
  offset: string;
  onChange: (patch: Partial<ReportDraft>) => void;
}

/** "الموعد": the rhythm, its days and hour, and the next three sends. */
export function TimingGroup({ draft, now, offset, onChange }: TimingGroupProps) {
  const upcoming = nextSends({ ...draft, month_day: draft.monthDay }, now, offset, SHOWN_SENDS);
  return (
    <Group title={t('report.group_timing')}>
      <SegmentedField
        label={t('report.group_timing')}
        value={draft.cadence}
        options={['daily', 'weekly', 'monthly'] as const}
        optionLabel={(value) => t(`report.rhythm.${value}`)}
        onChange={(cadence) => onChange({ cadence, weekdays: daysFor(cadence, draft.weekdays) })}
      />
      {draft.cadence === 'monthly' ? (
        <Field label={t('report.month_day_label')}>
          {(props) => (
            <select {...props} value={draft.monthDay} onChange={(event) => onChange({ monthDay: Number(event.target.value) })} className={inputClass}>
              {MONTH_DAYS.map((day) => (
                <option key={day} value={day}>
                  {day}
                </option>
              ))}
              <option value={-1}>{t('report.month_last')}</option>
            </select>
          )}
        </Field>
      ) : (
        <DayToggles draft={draft} onDays={(weekdays) => onChange({ weekdays })} />
      )}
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
      <Hint>{fillLtr(t('alert.hint_zone'), { offset })}</Hint>
      <div className="flex flex-col gap-1">
        <span className="text-label font-medium text-ink-2">{t('report.next_sends')}</span>
        {upcoming.length === 0 ? (
          <Hint>{t('report.problem_days')}</Hint>
        ) : (
          <ol className="flex flex-col gap-0.5 text-label text-muted">
            {upcoming.map((at) => (
              <li key={at.getTime()}>{withWhen(`${dayName(zoneDay(at, offset).getDay())}${t('alert.s.comma')}{when}`, whenAt(at, now, offset))}</li>
            ))}
          </ol>
        )}
      </div>
    </Group>
  );
}

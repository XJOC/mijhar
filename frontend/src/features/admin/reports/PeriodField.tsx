import { useId } from 'react';

import { Checkbox, inputClass } from '../../../components/form';
import { Icon } from '../../../components/icons';
import { t, type MessageKey } from '../../../i18n';
import { CHIP } from '../../dashboards/filterChip';
import { resolveDate } from '../../dashboards/period';
import { periodValues, periodWords, readPeriodChoice, type PeriodChoice } from './reportPeriod';

type OptionId = 'rolling7' | 'rolling30' | 'rolling90' | 'this_month' | 'last_month' | 'yesterday' | 'today' | 'all' | 'dates' | 'other';

const OPTIONS: readonly Exclude<OptionId, 'other'>[] = ['rolling7', 'rolling30', 'rolling90', 'this_month', 'last_month', 'yesterday', 'today', 'all', 'dates'];

const LABEL: Record<Exclude<OptionId, 'rolling7' | 'other'>, MessageKey> = {
  rolling30: 'period.last_30',
  rolling90: 'period.last_90',
  this_month: 'period.this_month',
  last_month: 'period.last_month',
  yesterday: 'period.yesterday',
  today: 'period.today',
  all: 'period.all_time',
  dates: 'report.period.dates',
};

function optionOf(choice: PeriodChoice): OptionId {
  switch (choice.kind) {
    case 'rolling':
      return `rolling${choice.days}`;
    case 'preset':
      return choice.id;
    default:
      return choice.kind;
  }
}

/** What picking an option means. Two dates start from what the previous choice covers today, so nothing is blank. */
function choiceOf(id: OptionId, previous: PeriodChoice, today: Date): PeriodChoice {
  const excludeSendDay = previous.kind === 'rolling' ? previous.excludeSendDay : true;
  switch (id) {
    case 'rolling7':
      return { kind: 'rolling', days: 7, excludeSendDay };
    case 'rolling30':
      return { kind: 'rolling', days: 30, excludeSendDay };
    case 'rolling90':
      return { kind: 'rolling', days: 90, excludeSendDay };
    case 'all':
      return { kind: 'all' };
    case 'dates': {
      const [from, to] = previous.kind === 'all' ? periodValues({ kind: 'rolling', days: 7, excludeSendDay: true }) : periodValues(previous);
      return { kind: 'dates', from: resolveDate(from, today) ?? '', to: resolveDate(to, today) ?? '' };
    }
    case 'other':
      return previous;
    default:
      return { kind: 'preset', id };
  }
}

function DateInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <label htmlFor={id} className="text-label text-muted">
        {label}
      </label>
      <input id={id} type="date" dir="ltr" value={value} onChange={(event) => onChange(event.target.value)} className={`${inputClass} font-figure`} />
    </div>
  );
}

interface PeriodFieldProps {
  from: string;
  to: string;
  /** The day of the next send, so the line under the field names the dates that report will cover. */
  nextSend: { day: Date; words: string } | null;
  onChange: (from: string, to: string) => void;
}

/** Whether the values move with each send, and what the next one will cover. */
function Note({ choice, from, to, nextSend }: { choice: PeriodChoice; from: string; to: string; nextSend: PeriodFieldProps['nextSend'] }) {
  if (choice.kind === 'all') {
    return null;
  }
  const dates = choice.kind === 'dates' ? null : nextSend && [resolveDate(from, nextSend.day), resolveDate(to, nextSend.day)];
  return (
    <p className="text-label-small text-muted text-pretty">
      {choice.kind === 'dates' ? t('report.period.fixed_note') : t('report.period.moves_note').replace('{name}', periodWords(from, to))}
      {dates?.[0] != null && dates[1] != null && nextSend !== null && ` ${t('report.period.covers').replace('{send}', nextSend.words).replace('{dates}', periodWords(dates[0], dates[1]))}`}
    </p>
  );
}

/**
 * The report's period over the dashboard's two date filters: a ready-made one that moves with each send, or two
 * fixed dates. "استبعد يوم الإرسال" is on for a rolling period, because the report arrives before its day ends.
 */
export function PeriodField({ from, to, nextSend, onChange }: PeriodFieldProps) {
  const choice = readPeriodChoice(from, to);
  const today = new Date();
  const set = (next: PeriodChoice) => onChange(...periodValues(next));
  const rolling = choice.kind === 'rolling' ? choice : null;
  const weekLabel = t(rolling?.excludeSendDay === false ? 'period.last_7' : 'report.period.week');
  return (
    <div className="flex flex-col gap-2">
      <label className={`${CHIP} max-phone:flex-none! w-full focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`}>
        <span className="text-muted">{t('period.label')}</span>
        <select value={optionOf(choice)} onChange={(event) => set(choiceOf(event.target.value as OptionId, choice, today))} className="min-w-0 flex-1 cursor-pointer appearance-none bg-transparent pe-5 text-ink outline-none">
          {OPTIONS.map((id) => (
            <option key={id} value={id}>
              {id === 'rolling7' ? weekLabel : t(LABEL[id])}
            </option>
          ))}
          {choice.kind === 'other' && <option value="other">{periodWords(from, to)}</option>}
        </select>
        <Icon name="chevronDown" size={16} className="pointer-events-none absolute end-2.25 text-muted" />
      </label>
      {choice.kind === 'dates' && (
        <div className="flex gap-2">
          <DateInput label={t('period.from')} value={choice.from} onChange={(value) => onChange(value, choice.to)} />
          <DateInput label={t('period.to')} value={choice.to} onChange={(value) => onChange(choice.from, value)} />
        </div>
      )}
      {rolling !== null && <Checkbox label={t('report.period.exclude')} checked={rolling.excludeSendDay} onChange={(excludeSendDay) => set({ ...rolling, excludeSendDay })} />}
      <Note choice={choice} from={from} to={to} nextSend={nextSend} />
    </div>
  );
}

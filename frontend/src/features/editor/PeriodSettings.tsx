import { useId } from 'react';

import type { PeriodConfig, QueryResult, VisualConfig } from '../../api/types';
import { Checkbox, Field } from '../../components/form';
import { t, type MessageKey } from '../../i18n';
import { HEADING, SETTINGS_SELECT } from './columnControls';
import { changeComparison, periodBinding, periodCalendar, withPeriod, type PeriodSource } from './periodEditor';

type Props = {
  visual: VisualConfig;
  source: PeriodSource;
  result: QueryResult | null;
  onVisual: (visual: VisualConfig) => void;
};

type Settings = {
  period: PeriodConfig;
  calendar: ReturnType<typeof periodCalendar>;
  update: (period: PeriodConfig) => void;
};

const CONTROL = `${SETTINGS_SELECT} min-h-11 min-w-0 aria-invalid:border-down`;
const HINT = 'text-label text-ink-2';

function Coverage({ period, calendar: { issue }, update }: Settings) {
  const { coverage_start, coverage_end } = period;
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-1 text-body font-medium">{t('timeEditor.coverage')}</legend>
      <p className={HINT}>{t('timeEditor.coverageHint')}</p>
      <Field label={t('timeEditor.start')} error={issue === 'timeEditor.startRequired' ? issue : undefined}>
        {props => (
          <input {...props} type="date" dir="ltr" required className={`${CONTROL} font-figure`}
            value={coverage_start} max={coverage_end || '9999-12-30'}
            onChange={event => update({ ...period, coverage_start: event.target.value })} />
        )}
      </Field>
      <Field label={t('timeEditor.end')} error={issue === 'timeEditor.endRequired' || issue === 'timeEditor.order' ? issue : undefined}>
        {props => (
          <input {...props} type="date" dir="ltr" required className={`${CONTROL} font-figure`}
            value={coverage_end} min={coverage_start} max="9999-12-30"
            onChange={event => update({ ...period, coverage_end: event.target.value })} />
        )}
      </Field>
      {issue === 'timeEditor.outside' && <p className="text-control text-down">{t(issue)}</p>}
    </fieldset>
  );
}

function CustomStart({ period, calendar: { issue, latest, last }, update }: Settings) {
  const error = issue === 'timeEditor.overlap' || issue === 'timeEditor.customOutside' || issue === 'timeEditor.customRequired' ? issue : undefined;
  return (
    <div className="flex flex-col gap-1">
      <Field label={t('timeEditor.customStart')} error={error}>
        {props => (
          <input {...props} className={`${CONTROL} font-figure`} type="date" dir="ltr" required
            min={period.coverage_start} max={latest ?? period.coverage_end} value={period.custom_start ?? ''}
            onChange={event => update({ ...period, custom_start: event.target.value })} />
        )}
      </Field>
      {latest && <p className={HINT}>{t('timeEditor.latest')} <bdi dir="ltr" className="font-figure">{latest}</bdi></p>}
      {last && <p className="text-control font-medium">{t('timeEditor.customEnd')} <bdi dir="ltr" className="font-figure">{last}</bdi></p>}
    </div>
  );
}

const BASIS_HINT = {
  previous: 'timeEditor.previousHint',
  year: 'timeEditor.yearHint',
  custom: 'timeEditor.customHint',
} as const satisfies Record<PeriodConfig['comparison'], MessageKey>;

function Comparison(settings: Settings) {
  const { period, update, calendar: { issue, note } } = settings;
  return (
    <>
      <Field label={t('timeEditor.zone')} error={issue === 'timeEditor.zoneRequired' ? issue : undefined} hint={t('timeEditor.closed')}>
        {props => (
          <select {...props} className={CONTROL} value={period.time_zone} onChange={event => {
            const time_zone = event.target.value;
            if (time_zone === 'UTC' || time_zone === 'Asia/Riyadh') update({ ...period, time_zone });
          }}>
            <option value="UTC">{t('timeEditor.utc')}</option>
            <option value="Asia/Riyadh">{t('timeEditor.riyadh')}</option>
          </select>
        )}
      </Field>
      <Field label={t('timeEditor.basis')} error={issue === 'timeEditor.basisRequired' ? issue : undefined} hint={t(BASIS_HINT[period.comparison])}>
        {props => (
          <select {...props} className={CONTROL} value={period.comparison} onChange={event => {
            const basis = event.target.value;
            if (basis === 'previous' || basis === 'year' || basis === 'custom') update(changeComparison(period, basis));
          }}>
            <option value="previous">{t('timeEditor.previous')}</option>
            <option value="year">{t('timeEditor.year')}</option>
            <option value="custom">{t('timeEditor.custom')}</option>
          </select>
        )}
      </Field>
      {period.comparison === 'custom' && <CustomStart {...settings} />}
      {issue === 'timeEditor.invalidRange' && <p className="text-control text-down">{t(issue)}</p>}
      {note && <p className={HINT}>{t(note)}</p>}
    </>
  );
}

function PeriodFields({ visual, source, result, onVisual }: Props) {
  const { period } = visual;
  if (!period) return null;
  const calendar = periodCalendar(period, source.values, result);
  const update = (next: PeriodConfig) => onVisual({ ...visual, period: next });
  return (
    <div className="flex min-w-0 flex-col gap-3 wrap-anywhere [&_label]:min-w-0 [&_span]:text-label">
      <Comparison period={period} calendar={calendar} update={update} />
      <Coverage period={period} calendar={calendar} update={update} />
      <p className="text-label text-warn">{t('timeEditor.private')}</p>
      <details className={HINT} onKeyDown={event => {
        if (event.key !== 'Escape' || !event.currentTarget.open) return;
        event.stopPropagation();
        event.currentTarget.open = false;
        event.currentTarget.querySelector('summary')?.focus();
      }}>
        <summary className="min-h-11 cursor-pointer py-2 text-control font-medium text-accent-text">{t('timeEditor.more')}</summary>
        <p>{t('timeEditor.limits')}</p>
        <p className="mt-2">{t('timeEditor.gaps')}</p>
        <p className="mt-2">{t('timeEditor.zeroBase')}</p>
      </details>
      <div className="[&>label]:min-h-11">
        <Checkbox label={t('timeEditor.money')} checked={visual.money.length > 0}
          onChange={on => onVisual({ ...visual, money: on ? visual.y : [] })} />
      </div>
    </div>
  );
}

export function PeriodSettings(props: Props) {
  const { visual, source, onVisual } = props;
  const id = useId();
  const binding = periodBinding(visual, source);
  const active = visual.period !== undefined;
  if (!active && typeof binding === 'string') return <p className={HINT}>{t(binding)}</p>;
  return (
    <>
      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-body font-medium">
        <input type="checkbox" className="size-4 shrink-0 accent-accent" aria-describedby={id} checked={active}
          onChange={() => onVisual(withPeriod(visual, active || typeof binding === 'string' ? null : binding))} />
        {t('timeEditor.enable')}
      </label>
      {typeof binding === 'string' ? (
        <p id={id} role="alert" className="text-control text-down">{t(binding)}</p>
      ) : (
        <>
          <dl id={id} className="grid min-w-0 gap-1 wrap-anywhere text-control">
            <dt className={HEADING}>{t('timeEditor.pair')}</dt>
            <dd><bdi>{binding.pair.from.label || binding.pair.from.name}</bdi> – <bdi>{binding.pair.to.label || binding.pair.to.name}</bdi></dd>
            {active && (
              <>
                <dt className={HEADING}>{t('editor.date_column')}</dt>
                <dd className="font-mono text-code"><bdi>{binding.day}</bdi></dd>
                <dt className={HEADING}>{t('timeEditor.sum')}</dt>
                <dd className="font-mono text-code"><bdi>{binding.sum}</bdi></dd>
              </>
            )}
          </dl>
          {active && <PeriodFields {...props} />}
        </>
      )}
    </>
  );
}

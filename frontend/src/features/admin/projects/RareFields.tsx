import { Fragment, useId } from 'react';

import { Field } from '../../../components/form';
import { Icon } from '../../../components/icons';
import { language, plural, t, type MessageKey } from '../../../i18n';
import { formatNumber } from '../../dashboards/charts/format';
import { textInput, type Binding, type FormErrors } from './ConnectionFields';
import { FORM_GRID, THIRD } from './formGrid';
import { LIMIT_KEYS, limitValue, type LimitKey, type ProjectForm } from './projectInput';

const LIMIT_LABELS: Record<LimitKey, MessageKey> = {
  max_connections: 'projects.max_connections',
  max_rows: 'projects.max_rows',
  max_bytes: 'projects.max_bytes',
  query_timeout_ms: 'projects.query_timeout_ms',
};

/** Whether something in the folded part is wrong. */
export function isRare(errors: FormErrors): boolean {
  return errors.slug !== undefined || LIMIT_KEYS.some((key) => errors[key] !== undefined);
}

/** The unit's word comes from the browser, in the form its language takes after that number. */
function amount(key: LimitKey, text: string, unit: 'megabyte' | 'second'): string | null {
  if (limitValue(key, text) === null) {
    return null;
  }
  return new Intl.NumberFormat(`${language.code}-u-nu-latn`, { style: 'unit', unit, unitDisplay: 'long' }).format(Number(text));
}

/** What the folded fields hold now. A value that is wrong is left out until it is right. */
function held(form: ProjectForm): string[] {
  const rows = limitValue('max_rows', form.max_rows);
  const parts = [
    form.slug === '' ? null : form.slug,
    rows === null ? null : plural('table.rows', rows, formatNumber(rows)),
    amount('max_bytes', form.max_bytes, 'megabyte'),
    amount('query_timeout_ms', form.query_timeout_ms, 'second'),
  ];
  return parts.filter((part) => part !== null);
}

interface RareFieldsProps extends Binding {
  errors: FormErrors;
  open: boolean;
  onToggle: () => void;
}

/** The identifier and the limits: right as they are for nearly every database, so a line says them until it is pressed. */
export function RareFields({ errors, open, onToggle, ...binding }: RareFieldsProps) {
  const fields = useId();
  return (
    <div className="border-y border-grid py-1">
      <button type="button" aria-expanded={open} aria-controls={fields} onClick={onToggle} className="flex min-h-control w-full items-center gap-x-3 rounded-sm text-start text-control font-medium">
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
          {t('projects.more')}
          <span className={`text-label font-normal text-muted ${open ? 'invisible max-phone:hidden' : ''}`}>
            {held(binding.form).map((part, index) => (
              <Fragment key={part}>
                {index > 0 && ' · '}
                <bdi className="whitespace-nowrap">{part}</bdi>
              </Fragment>
            ))}
          </span>
        </span>
        <Icon name="chevronDown" size={16} className={`text-muted transition-transform duration-200 ease-standard ${open ? 'rotate-180' : ''}`} />
      </button>
      <div id={fields} hidden={!open} className="pt-1.5 pb-3">
        <div className={FORM_GRID}>
          <div className={THIRD}>
            <Field label={t('projects.slug')} hint={t('projects.slug_hint')} error={errors.slug}>
              {textInput(binding, 'slug', true)}
            </Field>
          </div>
          {LIMIT_KEYS.map((key) => (
            <div key={key} className={THIRD}>
              <Field label={t(LIMIT_LABELS[key])} error={errors[key]}>
                {textInput(binding, key, true)}
              </Field>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

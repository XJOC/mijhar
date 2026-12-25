import { useId } from 'react';

import type { SourceKind } from '../../../api/types';
import { Field, inputClass } from '../../../components/form';
import { t, type MessageKey } from '../../../i18n';
import type { FieldErrors } from '../validate';
import { FORM_GRID, THIRD, TWO_THIRDS } from './formGrid';
import type { ConnectionMethod, LimitKey, ProjectForm, TextKey } from './projectInput';

export type FormErrors = FieldErrors<TextKey | LimitKey>;

interface InputProps {
  id: string;
  'aria-invalid': boolean;
  'aria-describedby': string | undefined;
}

export interface Binding {
  form: ProjectForm;
  change: (part: Partial<ProjectForm>) => void;
}

/** The input of one form key; `ltr` for what is typed in Latin letters or digits. */
export function textInput(
  { form, change }: Binding,
  key: TextKey | LimitKey,
  ltr: boolean,
  extra: { type?: string; placeholder?: string; autoFocus?: boolean } = {},
) {
  return (props: InputProps) => (
    <input
      {...props}
      type={extra.type ?? 'text'}
      placeholder={extra.placeholder}
      autoFocus={extra.autoFocus}
      dir={ltr ? 'ltr' : undefined}
      autoComplete={extra.type === 'password' ? 'new-password' : 'off'}
      spellCheck={false}
      value={form[key]}
      onChange={(event) => change({ [key]: event.target.value })}
      className={`${inputClass} ${ltr ? 'tabular-nums rtl:text-end' : ''}`}
    />
  );
}

interface ConnectionFieldsProps extends Binding {
  errors: FormErrors;
  /** The project already stores a password, which the server never sends back. */
  hasPassword: boolean;
  /** The address changed since the password was saved, so the field must be filled in again. */
  passwordNeeded: boolean;
  /** There is no such database yet, so no password is missing from it. */
  adding: boolean;
}

/** How the project reaches its database: a choice of method, then only the fields that method needs. */
export function ConnectionFields({ form, change, errors, hasPassword, passwordNeeded, adding }: ConnectionFieldsProps) {
  const binding = { form, change };
  const onScreen = form.method === 'screen';
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 border-t border-grid p-0 pt-3.5">
      <legend className="sr-only">{t('projects.connection')}</legend>
      <MethodChoice {...binding} />
      <div className={FORM_GRID}>
        {onScreen ? (
          <HostFields {...binding} errors={errors} />
        ) : (
          <div className={TWO_THIRDS}>
            <Field
              label={t('projects.env_url_key')}
              hint={t(form.kind === 'sqlite' ? 'projects.env_url_key_hint_sqlite' : 'projects.env_url_key_hint')}
              error={errors.env_url_key}
            >
              {textInput(binding, 'env_url_key', true)}
            </Field>
          </div>
        )}
        {/* A SQLite file has one database, and the form sends its name, main, itself. */}
        {form.kind !== 'sqlite' && (
          <div className={THIRD}>
            {/* PostgreSQL's connection URL names the database, so this field is a schema there. */}
            <Field
              label={t(form.kind === 'postgres' ? 'projects.db_name_postgres' : 'projects.db_name')}
              hint={form.kind === 'postgres' ? t('projects.db_name_hint_postgres') : undefined}
              error={errors.db_name}
            >
              {textInput(binding, 'db_name', true)}
            </Field>
          </div>
        )}
        {onScreen && (
          <>
            <div className={THIRD}>
              <Field label={t('projects.user')} hint={t('projects.user_hint')} error={errors.user}>
                {textInput(binding, 'user', true)}
              </Field>
            </div>
            <div className={THIRD}>
              <PasswordField {...binding} error={errors.password} saved={hasPassword} needed={passwordNeeded} missing={!adding && !hasPassword} />
            </div>
          </>
        )}
      </div>
      {!onScreen && hasPassword && <p className="text-label text-warn">{t('projects.method_env_drops')}</p>}
    </fieldset>
  );
}

/** Inside a container these names are the container itself, not the machine it runs on. */
const THIS_MACHINE = /^(localhost|127\.0\.0\.1|::1)$/i;

function HostFields({ errors, ...binding }: Binding & { errors: FormErrors }) {
  return (
    <>
      <div className="col-span-2 phone:col-span-8">
        <Field
          label={t('projects.host')}
          hint={THIS_MACHINE.test(binding.form.host.trim()) ? t('projects.host_docker_hint') : undefined}
          error={errors.host}
        >
          {textInput(binding, 'host', true, { placeholder: 'db.example.com' })}
        </Field>
      </div>
      <div className="phone:col-span-4">
        <Field label={t('projects.port')} error={errors.port}>
          {textInput(binding, 'port', true)}
        </Field>
      </div>
    </>
  );
}

interface PasswordFieldProps extends Binding {
  error: MessageKey | undefined;
  saved: boolean;
  /** The saved one belongs to another address. */
  needed: boolean;
  /** The database is there and has none, so it does not run. */
  missing: boolean;
}

function PasswordField({ error, saved, needed, missing, ...binding }: PasswordFieldProps) {
  const hint = needed ? 'projects.password_new_address' : missing ? 'projects.password_missing_hint' : undefined;
  return (
    <Field label={t('projects.password')} hint={hint && t(hint)} error={error}>
      {textInput(binding, 'password', true, {
        type: 'password',
        placeholder: saved && !needed ? t('projects.password_kept') : undefined,
      })}
    </Field>
  );
}

const METHODS: readonly { value: ConnectionMethod; label: MessageKey }[] = [
  { value: 'screen', label: 'projects.method_screen' },
  { value: 'env', label: 'projects.method_env' },
];

/** Only MySQL and MariaDB projects can connect from the fields on this screen (PROJECT_PLAN.md, 2.22). */
const NOT_FROM_SCREEN: Partial<Record<SourceKind, MessageKey>> = {
  postgres: 'projects.method_screen_postgres',
  sqlite: 'projects.method_screen_sqlite',
};

function MethodChoice({ form, change }: Binding) {
  const groupName = useId();
  const refused = NOT_FROM_SCREEN[form.kind];
  // The variable's own field says where its URL is kept.
  const note = refused ?? (form.method === 'screen' ? 'projects.method_note' : undefined);
  return (
    <div>
      <div className="flex flex-wrap gap-x-7">
        {METHODS.map((option) => (
          <label key={option.value} className="flex min-h-control items-center gap-2.5 text-control has-disabled:text-muted">
            <input
              type="radio"
              name={groupName}
              value={option.value}
              checked={form.method === option.value}
              disabled={option.value === 'screen' && refused !== undefined}
              onChange={() => change({ method: option.value })}
              className="size-4 shrink-0 accent-accent"
            />
            {t(option.label)}
          </label>
        ))}
      </div>
      {note !== undefined && <p className="text-label text-muted text-pretty">{t(note)}</p>}
    </div>
  );
}

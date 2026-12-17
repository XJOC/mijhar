import { useId, type Dispatch, type SetStateAction } from 'react';

import type { SourceKind } from '../../../api/types';
import { Field, inputClass } from '../../../components/form';
import { t, type MessageKey } from '../../../i18n';
import type { FieldErrors } from '../validate';
import type { ConnectionMethod, LimitKey, ProjectForm, TextKey } from './projectInput';

export type FormErrors = FieldErrors<TextKey | LimitKey>;

interface InputProps {
  id: string;
  'aria-invalid': boolean;
  'aria-describedby': string | undefined;
}

interface Binding {
  form: ProjectForm;
  setForm: Dispatch<SetStateAction<ProjectForm>>;
}

/** The input of one form key; `ltr` for what is typed in Latin letters or digits. */
export function textInput(
  { form, setForm }: Binding,
  key: TextKey | LimitKey,
  ltr: boolean,
  extra: { type?: string; placeholder?: string } = {},
) {
  return (props: InputProps) => (
    <input
      {...props}
      type={extra.type ?? 'text'}
      placeholder={extra.placeholder}
      dir={ltr ? 'ltr' : undefined}
      autoComplete={extra.type === 'password' ? 'new-password' : 'off'}
      spellCheck={false}
      value={form[key]}
      onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))}
      className={`${inputClass} ${ltr ? 'text-end tabular-nums' : ''}`}
    />
  );
}

interface MethodOption {
  value: ConnectionMethod;
  label: MessageKey;
  hint: MessageKey;
}

const METHODS: readonly MethodOption[] = [
  { value: 'screen', label: 'projects.method_screen', hint: 'projects.method_screen_hint' },
  { value: 'env', label: 'projects.method_env', hint: 'projects.method_env_hint' },
];

interface ConnectionFieldsProps extends Binding {
  errors: FormErrors;
  /** The project already stores a password, which the server never sends back. */
  hasPassword: boolean;
  /** The address changed since the password was saved, so the field must be filled in again. */
  passwordNeeded: boolean;
  /** Only MySQL and MariaDB projects can connect from these fields (PROJECT_PLAN.md, 2.22). */
  kind: SourceKind;
}

/** How the project reaches its database: a choice of method, then only the fields that method needs. */
export function ConnectionFields({ form, setForm, errors, hasPassword, passwordNeeded, kind }: ConnectionFieldsProps) {
  const binding = { form, setForm };
  const onScreen = form.method === 'screen';
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
      <legend className="mb-1 p-0 text-label font-medium text-ink-2">{t('projects.connection')}</legend>
      <MethodChoice form={form} setForm={setForm} screenAllowed={kind === 'mysql'} kind={kind} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        {onScreen ? (
          <>
            <div className="sm:col-span-3">
              <Field label={t('projects.host')} hint={t('projects.host_hint')} error={errors.host}>
                {textInput(binding, 'host', true)}
              </Field>
            </div>
            <Field label={t('projects.port')} error={errors.port}>
              {textInput(binding, 'port', true)}
            </Field>
            <div className="sm:col-span-2">
              <Field label={t('projects.user')} hint={t('projects.user_hint')} error={errors.user}>
                {textInput(binding, 'user', true)}
              </Field>
            </div>
            <div className="sm:col-span-2">
              <PasswordField {...binding} error={errors.password} hasPassword={hasPassword} needed={passwordNeeded} />
            </div>
          </>
        ) : (
          <div className="sm:col-span-2">
            <Field
              label={t('projects.env_url_key')}
              hint={t(kind === 'sqlite' ? 'projects.env_url_key_hint_sqlite' : 'projects.env_url_key_hint')}
              error={errors.env_url_key}
            >
              {textInput(binding, 'env_url_key', true)}
            </Field>
          </div>
        )}
        {/* A SQLite file has one database, and the form sends its name, main, itself. */}
        {kind !== 'sqlite' && (
          <div className="sm:col-span-2">
            {/* PostgreSQL's connection URL names the database, so this field is a schema there. */}
            <Field
              label={t(kind === 'postgres' ? 'projects.db_name_postgres' : 'projects.db_name')}
              hint={t(kind === 'postgres' ? 'projects.db_name_hint_postgres' : 'projects.db_name_hint')}
              error={errors.db_name}
            >
              {textInput(binding, 'db_name', true)}
            </Field>
          </div>
        )}
      </div>
      {!onScreen && hasPassword && <p className="text-label text-muted">{t('projects.method_env_drops')}</p>}
    </fieldset>
  );
}

function PasswordField({
  form,
  setForm,
  error,
  hasPassword,
  needed,
}: Binding & { error: MessageKey | undefined; hasPassword: boolean; needed: boolean }) {
  const input = textInput({ form, setForm }, 'password', true, {
    type: 'password',
    placeholder: hasPassword && !needed ? t('projects.password_kept') : undefined,
  });
  const hint = needed
    ? 'projects.password_new_address'
    : hasPassword
      ? 'projects.password_saved_hint'
      : 'projects.password_missing_hint';
  return (
    <Field
      label={t('projects.password')}
      hint={t(hint)}
      error={error}
    >
      {input}
    </Field>
  );
}

function MethodChoice({ form, setForm, screenAllowed, kind }: Binding & { screenAllowed: boolean; kind: SourceKind }) {
  const groupName = useId();
  return (
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {METHODS.map((option) => {
          const disabled = option.value === 'screen' && !screenAllowed;
          return (
            <label key={option.value} className="flex items-start gap-2.5 text-control">
              <input
                type="radio"
                name={groupName}
                value={option.value}
                checked={form.method === option.value}
                disabled={disabled}
                onChange={() => setForm((current) => ({ ...current, method: option.value }))}
                className="mt-1 size-4 shrink-0 accent-accent"
              />
              <span className="flex flex-col">
                {t(option.label)}
                <span className="text-label-small text-muted">
                  {t(disabled ? (kind === 'sqlite' ? 'projects.method_screen_sqlite' : 'projects.method_screen_postgres') : option.hint)}
                </span>
              </span>
            </label>
          );
        })}
      </div>
  );
}

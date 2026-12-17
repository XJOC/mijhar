import { useState } from 'react';

import type { ProjectFields, SourceKind } from '../../../api/types';
import { Checkbox, Field, Form, inputClass } from '../../../components/form';
import { t, type MessageKey } from '../../../i18n';
import { ConnectionFields, textInput, type FormErrors } from './ConnectionFields';
import { ProjectRequestError } from './ProjectRequestError';
import { LIMIT_KEYS, parseProjectForm, passwordRequired, type LimitKey, type ProjectForm as FormState } from './projectInput';

const LIMIT_LABELS: Record<LimitKey, MessageKey> = {
  max_connections: 'projects.max_connections',
  max_rows: 'projects.max_rows',
  max_bytes: 'projects.max_bytes',
  query_timeout_ms: 'projects.query_timeout_ms',
};

/** The kinds a project can have today; the server refuses the rest. */
const KINDS: readonly { kind: SourceKind; label: MessageKey }[] = [
  { kind: 'mysql', label: 'projects.kind_mysql' },
  { kind: 'postgres', label: 'projects.kind_postgres' },
  { kind: 'sqlite', label: 'projects.kind_sqlite' },
];

function toKind(value: string): SourceKind | undefined {
  return KINDS.find((entry) => entry.kind === value)?.kind;
}

function KindField({ value, onChange }: { value: SourceKind; onChange: (kind: SourceKind) => void }) {
  return (
    <Field label={t('projects.kind')}>
      {(props) => (
        <select
          {...props}
          value={value}
          onChange={(event) => onChange(toKind(event.target.value) ?? value)}
          className={inputClass}
        >
          {KINDS.map((entry) => (
            <option key={entry.kind} value={entry.kind}>
              {t(entry.label)}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

/** What the page does once the server has accepted the body. */
export interface SavedActions {
  /** Back to the starting values, for the add form. */
  reset: () => void;
  /** Empties the password field and nothing else, for the edit form. */
  clearPassword: () => void;
}

interface ProjectFormProps {
  initial: FormState;
  /** The project already stores a password; the server never sends it back, so this is all the form can know. */
  hasPassword: boolean;
  submitLabel: string;
  pending: boolean;
  error: unknown;
  onSubmit: (body: ProjectFields, saved: SavedActions) => void;
}

/** The same fields for adding and editing a project. */
export function ProjectForm({ initial, hasPassword, submitLabel, pending, error, onSubmit }: ProjectFormProps) {
  const [form, setForm] = useState<FormState>(initial);
  const [errors, setErrors] = useState<FormErrors>({});
  const binding = { form, setForm };
  // `initial` holds the saved values on the edit form, the only one where a password can already exist.
  const savedAddress = hasPassword ? { host: initial.host, port: initial.port, user: initial.user } : null;

  function submit() {
    const result = parseProjectForm(form, savedAddress);
    setErrors(result.ok ? {} : result.errors);
    if (result.ok) {
      onSubmit(result.body, {
        reset: () => setForm(initial),
        clearPassword: () => setForm((current) => ({ ...current, password: '' })),
      });
    }
  }

  return (
    <div className="min-w-0 wrap-anywhere max-phone:[&_button]:h-auto max-phone:[&_button]:min-h-11 max-phone:[&_button]:whitespace-normal">
      <Form onSubmit={submit} submitLabel={submitLabel} pending={pending} error={null} actions={<ProjectRequestError error={error} />}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label={t('projects.name')} hint={t('projects.name_hint')} error={errors.name}>
            {textInput(binding, 'name', false)}
          </Field>
          <Field label={t('projects.slug')} hint={t('projects.slug_hint')} error={errors.slug}>
            {textInput(binding, 'slug', true)}
          </Field>
          <KindField
            value={form.kind}
            onChange={(kind) => setForm((current) => ({ ...current, kind, method: kind === 'mysql' ? current.method : 'env' }))}
          />
        </div>
        <ConnectionFields
          {...binding}
          errors={errors}
          hasPassword={hasPassword}
          passwordNeeded={passwordRequired(form, savedAddress)}
          kind={form.kind}
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          {LIMIT_KEYS.map((key) => (
            <Field key={key} label={t(LIMIT_LABELS[key])} error={errors[key]}>
              {textInput(binding, key, true)}
            </Field>
          ))}
        </div>
        <Checkbox
          label={t('projects.is_active')}
          checked={form.is_active}
          onChange={(checked) => setForm((current) => ({ ...current, is_active: checked }))}
        />
      </Form>
    </div>
  );
}

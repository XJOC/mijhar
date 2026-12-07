import { useState } from 'react';

import type { ProjectFields } from '../../../api/types';
import { Checkbox, Field, Form, inputClass } from '../../../components/form';
import { t, type MessageKey } from '../../../i18n';
import type { FieldErrors } from '../validate';
import { LIMIT_KEYS, parseProjectForm, type LimitKey, type ProjectForm as FormState, type TextKey } from './projectInput';

interface TextField {
  key: TextKey;
  label: MessageKey;
  hint: MessageKey;
  /** Identifiers are typed in Latin letters, so they read left to right. */
  ltr: boolean;
}

const TEXT_FIELDS: readonly TextField[] = [
  { key: 'name', label: 'projects.name', hint: 'projects.name_hint', ltr: false },
  { key: 'slug', label: 'projects.slug', hint: 'projects.slug_hint', ltr: true },
  { key: 'env_url_key', label: 'projects.env_url_key', hint: 'projects.env_url_key_hint', ltr: true },
  { key: 'db_name', label: 'projects.db_name', hint: 'projects.db_name_hint', ltr: true },
];

const LIMIT_LABELS: Record<LimitKey, MessageKey> = {
  max_connections: 'projects.max_connections',
  max_rows: 'projects.max_rows',
  max_bytes: 'projects.max_bytes',
  query_timeout_ms: 'projects.query_timeout_ms',
};

interface ProjectFormProps {
  initial: FormState;
  submitLabel: string;
  pending: boolean;
  error: unknown;
  onSubmit: (body: ProjectFields, reset: () => void) => void;
}

/** The same fields for adding and editing a project. */
export function ProjectForm({ initial, submitLabel, pending, error, onSubmit }: ProjectFormProps) {
  const [form, setForm] = useState<FormState>(initial);
  const [errors, setErrors] = useState<FieldErrors<TextKey | LimitKey>>({});

  function submit() {
    const result = parseProjectForm(form);
    setErrors(result.ok ? {} : result.errors);
    if (result.ok) {
      onSubmit(result.body, () => setForm(initial));
    }
  }

  function input(key: TextKey | LimitKey, ltr: boolean) {
    return (props: { id: string; 'aria-invalid': boolean; 'aria-describedby': string | undefined }) => (
      <input
        {...props}
        dir={ltr ? 'ltr' : undefined}
        autoComplete="off"
        value={form[key]}
        onChange={(event) => setForm({ ...form, [key]: event.target.value })}
        className={`${inputClass} ${ltr ? 'text-end tabular-nums' : ''}`}
      />
    );
  }

  return (
    <Form onSubmit={submit} submitLabel={submitLabel} pending={pending} error={error}>
      <div className="grid gap-3 sm:grid-cols-2">
        {TEXT_FIELDS.map((field) => (
          <Field key={field.key} label={t(field.label)} hint={t(field.hint)} error={errors[field.key]}>
            {input(field.key, field.ltr)}
          </Field>
        ))}
      </div>
      <p className="text-control text-muted">{t('projects.kind_mysql')}</p>
      <div className="grid gap-3 sm:grid-cols-4">
        {LIMIT_KEYS.map((key) => (
          <Field key={key} label={t(LIMIT_LABELS[key])} error={errors[key]}>
            {input(key, true)}
          </Field>
        ))}
      </div>
      <Checkbox
        label={t('projects.is_active')}
        checked={form.is_active}
        onChange={(checked) => setForm({ ...form, is_active: checked })}
      />
    </Form>
  );
}

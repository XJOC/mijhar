import { useState } from 'react';

import { Field, Form, inputClass } from '../../../components/form';
import { t } from '../../../i18n';
import { hasErrors, type FieldErrors } from '../validate';
import { validateDashboard, type DashboardForm as FormState } from './dashboardInput';

interface DashboardFormProps {
  initial: FormState;
  submitLabel: string;
  pending: boolean;
  error: unknown;
  onSubmit: (form: FormState) => void;
  onCancel: () => void;
}

/** Title and description, the same for adding and editing. */
export function DashboardForm({ initial, submitLabel, pending, error, onSubmit, onCancel }: DashboardFormProps) {
  const [form, setForm] = useState<FormState>(initial);
  const [errors, setErrors] = useState<FieldErrors<keyof FormState>>({});

  function submit() {
    const found = validateDashboard(form);
    setErrors(found);
    if (!hasErrors(found)) {
      onSubmit(form);
    }
  }

  const cancel = (
    <button type="button" onClick={onCancel} className="text-control text-muted hover:text-ink">
      {t('action.cancel')}
    </button>
  );
  return (
    <Form onSubmit={submit} submitLabel={submitLabel} pending={pending} error={error} actions={cancel}>
      <Field label={t('dashboards.title')} error={errors.title}>
        {(props) => (
          <input {...props} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} className={inputClass} />
        )}
      </Field>
      <Field label={t('dashboards.description')} hint={t('form.optional')}>
        {(props) => (
          <textarea
            {...props}
            rows={2}
            value={form.description}
            onChange={(event) => setForm({ ...form, description: event.target.value })}
            className={inputClass}
          />
        )}
      </Field>
    </Form>
  );
}

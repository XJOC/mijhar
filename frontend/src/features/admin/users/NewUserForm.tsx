import { useState } from 'react';

import { apiSend } from '../../../api/client';
import type { NewUser, User, WrittenRole } from '../../../api/types';
import { Field, Form, inputClass } from '../../../components/form';
import { t } from '../../../i18n';
import { adminKeys, useAdminMutation } from '../adminQueries';
import { roleLabel } from '../roles/roleName';
import { hasErrors, type FieldErrors } from '../validate';
import { RoleGives } from './RoleGives';
import { RoleSelect } from './RoleSelect';
import { EMPTY_NEW_USER, toNewUser, validateNewUser, type NewUserForm as FormState } from './userInput';

interface NewUserFormProps {
  roles: readonly WrittenRole[];
  /** What each role gives, in one line. */
  sentences: ReadonlyMap<number, string>;
}

export function NewUserForm({ roles, sentences }: NewUserFormProps) {
  const [form, setForm] = useState<FormState>(EMPTY_NEW_USER);
  const [errors, setErrors] = useState<FieldErrors<keyof FormState>>({});
  const create = useAdminMutation((body: NewUser) => apiSend<User>('POST', '/admin/users', body), [adminKeys.users, adminKeys.roles, adminKeys.allViewers]);
  const chosen = roles.find((role) => role.id === form.roleId);

  function submit() {
    const found = validateNewUser(form);
    setErrors(found);
    const body = toNewUser(form);
    if (hasErrors(found) || body === null) {
      return;
    }
    create.mutate(body, { onSuccess: () => setForm(EMPTY_NEW_USER) });
  }

  return (
    <Form onSubmit={submit} submitLabel={t('users.add')} pending={create.isPending} error={create.error}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t('users.email')} hint={t('users.email_hint')} error={errors.email}>
          {(props) => (
            <input
              {...props}
              type="email"
              dir="ltr"
              autoComplete="off"
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
              className={inputClass}
            />
          )}
        </Field>
        <Field label={t('users.name')} hint={t('form.optional')}>
          {(props) => (
            <input
              {...props}
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              className={inputClass}
            />
          )}
        </Field>
        <Field label={t('users.role')} error={errors.roleId}>
          {(props) => <RoleSelect {...props} value={form.roleId} roles={roles} onChange={(roleId) => setForm({ ...form, roleId })} />}
        </Field>
      </div>
      {chosen !== undefined && <RoleGives name={roleLabel(chosen)} gives={sentences.get(chosen.id) ?? ''} />}
    </Form>
  );
}

import { useState } from 'react';

import { ApiError, apiSend } from '../../../api/client';
import type { NewUser, User, WrittenRole } from '../../../api/types';
import { Button } from '../../../components/Button';
import { Field, Form, inputClass } from '../../../components/form';
import { t } from '../../../i18n';
import { adminKeys, useAdminMutation } from '../adminQueries';
import { roleLabel } from '../roles/roleName';
import { hasErrors, type FieldErrors } from '../validate';
import { RoleGives } from './RoleGives';
import { RoleSelect } from './RoleSelect';
import { EMPTY_NEW_USER, toNewUser, validateNewUser, type NewUserForm as FormState } from './userInput';

/** The email is the one thing two people cannot share. */
const taken = (error: unknown) => error instanceof ApiError && error.status === 409;

/** What is typed, what is wrong with it, and the request that adds the person. */
function useNewUser(onAdded: (user: User) => void) {
  const [form, setForm] = useState<FormState>(EMPTY_NEW_USER);
  const [errors, setErrors] = useState<FieldErrors<keyof FormState>>({});
  const create = useAdminMutation((body: NewUser) => apiSend<User>('POST', '/admin/users', body), [adminKeys.users, adminKeys.roles, adminKeys.allViewers]);

  function submit() {
    create.reset();
    const found = validateNewUser(form);
    setErrors(found);
    const body = toNewUser(form);
    if (hasErrors(found) || body === null) {
      return;
    }
    create.mutate(body, {
      onSuccess: (user) => user !== null && onAdded(user),
      onError: (error) => taken(error) && setErrors({ email: 'users.email_taken' }),
    });
  }

  /** What was said about the email was said about the one before. */
  function typeEmail(email: string) {
    setForm({ ...form, email });
    setErrors((said) => (said.roleId === undefined ? {} : { roleId: said.roleId }));
  }

  return { form, setForm, typeEmail, errors, submit, pending: create.isPending, error: taken(create.error) ? null : create.error };
}

interface NewUserFormProps {
  roles: readonly WrittenRole[];
  /** What each role gives, in one line. */
  sentences: ReadonlyMap<number, string>;
  /** The server has them, and the list on the page too. */
  onAdded: (user: User) => void;
  onCancel: () => void;
}

export function NewUserForm({ roles, sentences, onAdded, onCancel }: NewUserFormProps) {
  const { form, setForm, typeEmail, errors, submit, pending, error } = useNewUser(onAdded);
  const chosen = roles.find((role) => role.id === form.roleId);

  return (
    <Form
      onSubmit={submit}
      submitLabel={t('users.add')}
      pending={pending}
      error={error}
      actions={
        <Button disabled={pending} onClick={onCancel}>
          {t('action.cancel')}
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t('users.email')} hint={t('users.email_hint')} error={errors.email}>
          {(props) => (
            <input
              {...props}
              type="email"
              dir="ltr"
              autoFocus
              autoComplete="off"
              value={form.email}
              onChange={(event) => typeEmail(event.target.value)}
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

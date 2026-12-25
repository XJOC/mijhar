import { apiSend } from '../../../api/client';
import type { GoogleChange } from '../../../api/types';
import { adminKeys } from '../adminQueries';
import type { FieldErrors } from '../validate';

export const googleQueries = [adminKeys.signIn, ['auth', 'methods']] as const;

export function saveGoogle(change: GoogleChange) {
  return apiSend<null>('PUT', '/admin/sign-in/google', change);
}

export function validClientField(value: string): boolean {
  return /^[!-~]{1,512}$/.test(value);
}

/** What is wrong with a typed client, under the field it is wrong in. */
export function clientErrors(client: Record<'id' | 'secret', string>): FieldErrors<'id' | 'secret'> {
  const errors: FieldErrors<'id' | 'secret'> = {};
  for (const key of ['id', 'secret'] as const) {
    if (client[key] === '') errors[key] = 'form.required';
    else if (!validClientField(client[key])) errors[key] = 'signin.client_invalid';
  }
  return errors;
}

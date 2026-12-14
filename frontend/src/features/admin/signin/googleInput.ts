import { apiSend } from '../../../api/client';
import type { GoogleChange } from '../../../api/types';
import { adminKeys } from '../adminQueries';

export const googleQueries = [adminKeys.signIn, ['auth', 'methods']] as const;

export function saveGoogle(change: GoogleChange) {
  return apiSend<null>('PUT', '/admin/sign-in/google', change);
}

export function validClientField(value: string): boolean {
  return /^[!-~]{1,512}$/.test(value);
}

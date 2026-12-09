import { API_BASE } from '../../api/client';

const LOGIN_PATH = '/login';

/**
 * The page a sign-in should come back to, or null when there is none worth
 * keeping. The server refuses anything that is not a local path; this only
 * avoids sending what can never be one, and never sends /login back to itself.
 */
export function returnPath(path: string | null | undefined): string | null {
  // "//host" and "/\host" are read by a browser as another site.
  if (path === null || path === undefined || !path.startsWith('/') || path.startsWith('//') || path.startsWith('/\\')) {
    return null;
  }
  const [pathname] = path.split('?', 1);
  return pathname === LOGIN_PATH ? null : path;
}

/** The login page, remembering the page the user was on (`pathname + search`) when the session ended. */
export function loginPageUrl(path?: string): string {
  const returnTo = returnPath(path);
  return returnTo === null ? LOGIN_PATH : `${LOGIN_PATH}?return_to=${encodeURIComponent(returnTo)}`;
}

/** Where the login button goes, passing on the `return_to` the login page was opened with. */
export function oidcStartUrl(returnTo: string | null): string {
  const path = returnPath(returnTo);
  const start = `${API_BASE}/auth/oidc/start`;
  return path === null ? start : `${start}?return_to=${encodeURIComponent(path)}`;
}

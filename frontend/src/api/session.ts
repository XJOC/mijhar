import type { QueryClient } from '@tanstack/react-query';

import { loginPageUrl } from '../features/auth/loginUrls';

/**
 * The one way a session ends in the UI: after logout, and after any request
 * the server answers with 401. `returnTo` is the page to come back to after
 * the next sign-in; logout passes none, because leaving was the user's choice.
 */
export function endSession(client: QueryClient, returnTo?: string): void {
  // Cached answers belong to the user who just left; the next one must not see them.
  client.clear();
  // A full page load, not router navigation: this also runs from the query
  // cache, outside any component, where no router is at hand.
  window.location.replace(loginPageUrl(returnTo));
}

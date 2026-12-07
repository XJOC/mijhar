import type { QueryClient } from '@tanstack/react-query';

/**
 * The one way a session ends in the UI: after logout, and after any request
 * the server answers with 401.
 */
export function endSession(client: QueryClient): void {
  // Cached answers belong to the user who just left; the next one must not see them.
  client.clear();
  // A full page load, not router navigation: this also runs from the query
  // cache, outside any component, where no router is at hand.
  window.location.replace('/login');
}

import { hashKey, type QueryClient } from '@tanstack/react-query';

import { isForbidden, isUnauthenticated } from './errors';
import type { Me } from './types';
import { ME_QUERY_KEY } from '../features/auth/useMe';
import { loginPageUrl } from '../features/auth/loginUrls';
import { IDENTITY_KEY } from '../features/identity/brand';

// Long enough for the sign-in page to take over. Still here after it: the person chose to stay with unsaved work.
const LEAVING_MS = 3000;
let leaving = false;

/**
 * The one way a session ends in the UI: after logout, and after any request
 * the server answers with 401. `returnTo` is the page to come back to after
 * the next sign-in; logout passes none, because leaving was the user's choice.
 */
export function endSession(client: QueryClient, returnTo?: string): void {
  // The page on screen asks again while the sign-in page loads. Each refusal
  // would cancel that load and start another, or repeat the browser's question.
  if (leaving) return;
  leaving = true;
  // Cached answers belong to the user who just left; the next one must not see them.
  client.clear();
  // A full page load, not router navigation: this also runs from the query
  // cache, outside any component, where no router is at hand.
  window.location.replace(loginPageUrl(returnTo));
  setTimeout(() => { leaving = false; }, LEAVING_MS);
}

const meHash = hashKey(ME_QUERY_KEY);
// The organization's name and logos are public and the same for everyone. Dropping
// them would ask for them again, and leave the page on an answer nothing updates.
const identityHash = hashKey(IDENTITY_KEY);
let denied = false;
const listeners = new Set<() => void>();

export function accessDenied() {
  return denied;
}

export function subscribeAccess(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function setDenied(value: boolean) {
  if (denied === value) return;
  denied = value;
  for (const listener of listeners) listener();
}

function discardContent(client: QueryClient) {
  // Removal destroys each query, aborting its signal even for inactive entries.
  client.removeQueries({ predicate: ({ queryHash }) => queryHash !== meHash && queryHash !== identityHash });
  client.getMutationCache().clear();
}

export function denyAccess(client: QueryClient) {
  if (!client.getQueryData(ME_QUERY_KEY)) return;
  // Remounting the denied query would start the same request again.
  setDenied(true);
  discardContent(client);
}

export function accessKey(user: Me) {
  return JSON.stringify([user.id, user.role, user.role_id, user.access_revision]);
}

export function currentAccessKey(client: QueryClient) {
  const user = client.getQueryData<Me>(ME_QUERY_KEY);
  return user && accessKey(user);
}

// Direct downloads bypass the query cache. An old request must not close a newer session.
export function handleDirectAccessError(client: QueryClient, key: string | undefined, error: unknown) {
  if (!key || currentAccessKey(client) !== key) return;
  if (isUnauthenticated(error)) {
    endSession(client, window.location.pathname + window.location.search);
  } else if (isForbidden(error) && !accessDenied()) {
    denyAccess(client);
  }
}

/** Includes direct cache writes from password sign-in and setup. */
export function trackAccess(client: QueryClient) {
  let previous: string | undefined;
  client.getQueryCache().subscribe((event) => {
    if (event.query.queryHash !== meHash) return;
    if (event.type === 'removed') {
      previous = undefined;
      setDenied(false);
    } else if (event.type === 'updated' && event.action.type === 'success') {
      const user = client.getQueryData<Me>(ME_QUERY_KEY);
      if (!user) return;
      // A direct sign-in can win the race with a pending check of the old cookie.
      if (event.action.manual && event.query.state.fetchStatus !== 'idle') {
        void event.query.cancel({ revert: true });
      }
      const next = accessKey(user);
      if (previous !== next) {
        previous = next;
        discardContent(client);
        setDenied(false);
      }
    }
  });
}

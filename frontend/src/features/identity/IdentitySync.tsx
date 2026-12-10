import { useLayoutEffect } from 'react';

import { applyIdentity } from './applyIdentity';
import { useIdentity } from './useIdentity';

/** Keeps the page on the organization's identity: once when it is read, and again after a save. */
export function IdentitySync() {
  const { data } = useIdentity();
  useLayoutEffect(() => {
    if (data !== undefined) {
      applyIdentity(data);
    }
  }, [data]);
  return null;
}

import { useRef, useState } from 'react';

/**
 * One request at a time, with its pending flag and last error. Not a React
 * Query mutation: the query client signs the user out on any 401, and a wrong
 * password is a 401 that must stay on this page.
 */
export function useAuthRequest() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const running = useRef(false);

  /** Resolves to undefined when the request failed or another one was still running. */
  async function run<T>(send: () => Promise<T>, onError?: (failure: unknown) => void): Promise<T | undefined> {
    if (running.current) {
      return undefined;
    }
    running.current = true;
    setPending(true);
    setError(null);
    try {
      return await send();
    } catch (failure) {
      setError(failure);
      onError?.(failure);
      return undefined;
    } finally {
      running.current = false;
      setPending(false);
    }
  }

  return { pending, error, run };
}

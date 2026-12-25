import { useEffect, useRef, useState } from 'react';

const COPIED_MS = 3000;

type CopyState = 'idle' | 'copied' | 'failed';

/** Copies `text`, and says so for three seconds: on the button, and in a line a screen reader announces. */
export function useCopy(text: string) {
  const [state, setState] = useState<CopyState>('idle');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
    } catch {
      // Insecure origins and denied permissions refuse; the text is still there to select by hand.
      setState('failed');
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState('idle'), COPIED_MS);
  }
  return { state, copy };
}

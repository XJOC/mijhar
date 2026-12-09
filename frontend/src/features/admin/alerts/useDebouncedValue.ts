import { useEffect, useState } from 'react';

/** How long the editor waits after the last change before it asks for a preview: each preview runs the card on the project's database. */
export const PREVIEW_DELAY_MS = 800;

/** Hands on the last value pushed, once nothing has been pushed for `delayMs`. */
export class Debouncer<T> {
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly settle: (value: T) => void,
    private readonly delayMs: number,
  ) {}

  push(value: T): void {
    this.cancel();
    this.timer = setTimeout(() => {
      this.timer = null;
      this.settle(value);
    }, this.delayMs);
  }

  cancel(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}

/** `value` as it stood when it last held still for `delayMs`; the first value is there at once. */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const debouncer = new Debouncer(setSettled, delayMs);
    debouncer.push(value);
    return () => debouncer.cancel();
  }, [value, delayMs]);
  return settled;
}

import { useState } from 'react';

/** The time this screen opened: relative times are worded once per visit, so a render never reads the clock. */
export function useNow(): number {
  return useState(() => Date.now())[0];
}

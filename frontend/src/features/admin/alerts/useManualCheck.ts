import { useState } from 'react';

import type { Alert } from '../../../api/types';
import { checkResult } from './alertView';

/**
 * A manual check's own state: whether one is running, and what the last one found. The inspector shows the
 * first as "جارٍ الفحص" and the second under the number.
 */
export function useManualCheck() {
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  return {
    checking,
    result,
    start: () => {
      setChecking(true);
      setResult(null);
    },
    end: (checked: Alert | null) => {
      setChecking(false);
      // A check that failed found nothing: the problem block says why.
      setResult(checked === null || checked.state === 'failed' ? null : checkResult(checked));
    },
  };
}

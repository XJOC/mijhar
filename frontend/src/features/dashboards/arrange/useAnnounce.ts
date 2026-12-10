import { useCallback, useState } from 'react';

import { t } from '../../../i18n';

export interface Message {
  text: string;
  /** Grows with each message, so the same words said twice are still read twice. */
  count: number;
}

/** What the live region says; it opens by naming the mode. */
export function useAnnounce() {
  const [message, setMessage] = useState<Message>(() => ({ text: t('arrange.announce_enter'), count: 0 }));
  const announce = useCallback((text: string) => setMessage((last) => ({ text, count: last.count + 1 })), []);
  return { message, announce };
}

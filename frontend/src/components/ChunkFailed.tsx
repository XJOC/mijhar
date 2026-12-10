import { useEffect } from 'react';

import { t, type MessageKey } from '../i18n';
import { showToast } from './toast';

/** The file of something opened on demand did not arrive: say so, since a click that does nothing says nothing. */
export function ChunkFailed({ message, onClose }: { message: MessageKey; onClose: () => void }) {
  useEffect(() => {
    showToast({ text: t(message) }, 8);
    onClose();
  }, [message, onClose]);
  return null;
}

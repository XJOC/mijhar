import { keepPreviousData, skipToken, useMutation, useQuery } from '@tanstack/react-query';

import { previewAlert, testAlert, type AlertBody } from '../../../api/alerts';
import { previewKey } from './alertDraft';
import { PREVIEW_DELAY_MS, useDebouncedValue } from './useDebouncedValue';

/** The body the preview is asked with: the recipients and the paused flag change nothing in the message, so they are not sent. */
function previewBody(body: AlertBody): AlertBody {
  return { ...body, recipients: [], paused: false };
}

/**
 * The email and the number now, for a draft. The request goes out only after the draft has held still for
 * 800 ms, because it runs the card; the previous answer stays on screen until the new one arrives. A draft
 * that cannot be sent yet (`body` null) asks for nothing.
 */
export function useAlertPreview(body: AlertBody | null) {
  const key = body === null ? null : previewKey(body);
  const settledKey = useDebouncedValue(key, PREVIEW_DELAY_MS);
  const settledBody = body !== null && settledKey === key ? previewBody(body) : null;
  const query = useQuery({
    queryKey: ['admin', 'alerts', 'preview', settledKey],
    queryFn: settledBody === null ? skipToken : ({ signal }) => previewAlert(settledBody, signal),
    placeholderData: keepPreviousData,
  });
  return { query, waiting: key !== settledKey, idle: body === null };
}

/** "أرسلها إليّ تجريبياً": the draft goes to the admin who asks and to nobody else. */
export function useTestSend() {
  return useMutation({ mutationFn: (body: AlertBody) => testAlert(body) });
}

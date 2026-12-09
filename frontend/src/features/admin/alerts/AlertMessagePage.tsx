import { skipToken, useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';

import { alertKey, fetchAlert, previewAlert } from '../../../api/alerts';
import { ErrorState, NotFound } from '../../../components/ErrorState';
import { Icon } from '../../../components/icons';
import { Skeleton } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { EmailFrame } from '../../mail/EmailFrame';
import { bodyFromAlert } from './alertDraft';

/**
 * "معاينة الرسالة": the email on its own, as it would arrive with the numbers of this moment. A 52px bar with the
 * way back and the title, then the message at 600px (the full width on a phone). The message is written by the
 * same code that sends it, so this is the email and not a drawing of it.
 */
export function AlertMessagePage() {
  const id = Number(useParams().id);
  const valid = Number.isSafeInteger(id) && id > 0;
  const alert = useQuery({ queryKey: alertKey(id), queryFn: ({ signal }) => fetchAlert(id, signal), enabled: valid });
  const message = useQuery({
    queryKey: [...alertKey(id), 'message'],
    queryFn: alert.isSuccess ? ({ signal }) => previewAlert(bodyFromAlert(alert.data, {}), signal) : skipToken,
  });
  const back = valid ? `/settings/alerts/${String(id)}` : '/settings/alerts';
  let body = <Skeleton lines={8} />;
  if (!valid) {
    body = <NotFound message={t('page.not_found')} />;
  } else if (alert.isError || message.isError) {
    const failed = alert.isError ? alert : message;
    body = <ErrorState error={failed.error} onRetry={() => void failed.refetch()} />;
  } else if (message.isSuccess) {
    body = <EmailFrame html={message.data.html} title={message.data.subject} width="desktop" height={600} />;
  }
  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-10 flex h-13 items-center gap-2.5 border-b border-seam bg-bg px-3">
        <Link to={back} aria-label={t('alert.back_to_alert')} title={t('alert.back_to_alert')} className="grid size-8 place-items-center rounded-sm text-ink-2 hover:bg-panel-2 hover:text-ink">
          <Icon name="chevronForward" className="rtl:-scale-x-100" />
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-title font-semibold">{alert.isSuccess ? fill(t('alert.message_title'), { name: alert.data.name }) : t('alert.preview_message')}</h1>
      </header>
      <div className="flex-1 p-5 max-phone:p-0">{body}</div>
    </div>
  );
}

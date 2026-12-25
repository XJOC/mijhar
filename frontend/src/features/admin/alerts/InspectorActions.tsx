import { useState } from 'react';
import { Link } from 'react-router';

import type { Alert } from '../../../api/types';
import { Button, buttonClass } from '../../../components/Button';
import { RequestError } from '../../../components/form';
import { plural, t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { useAlertActions } from './useAlertActions';
import { bodyFromAlert } from './alertDraft';

interface InspectorActionsProps {
  alert: Alert;
  mailOn: boolean;
  /** Said under the number when a manual check ends; null when the request itself failed. */
  onChecked: (alert: Alert | null) => void;
  onCheckStart: () => void;
  checking: boolean;
}

/** "افحص الآن", "تعديل" and "إيقاف مؤقت" at equal widths, with the check's confirmation in place (docs/design/alerts.md). */
export function InspectorActions({ alert, mailOn, onChecked, onCheckStart, checking }: InspectorActionsProps) {
  const actions = useAlertActions();
  const [asking, setAsking] = useState(false);
  const people = alert.recipients.filter((recipient) => !recipient.left).length;

  function check() {
    setAsking(false);
    onCheckStart();
    actions.check.mutate(alert.id, { onSuccess: onChecked, onError: () => onChecked(null) });
  }

  return (
    <div className="flex flex-col gap-3 px-4">
      <div className="grid grid-cols-3 gap-2 [&>*]:w-full">
        <Button disabled={!mailOn || alert.paused || checking} onClick={() => setAsking(true)}>
          {t('alert.check_now')}
        </Button>
        <Link to={`/settings/alerts/${String(alert.id)}/edit`} className={`${buttonClass()} no-underline`}>
          {t('action.edit')}
        </Link>
        <Button disabled={!mailOn || actions.update.isPending} onClick={() => actions.update.mutate({ id: alert.id, body: bodyFromAlert(alert, { paused: !alert.paused }) })}>
          {alert.paused ? t('alert.resume') : t('alert.pause')}
        </Button>
      </div>
      {asking && (
        <div role="group" aria-label={t('alert.check_confirm_label')} className="flex flex-col gap-2.5 rounded-md bg-bg p-3 text-label text-ink-2">
          <p className="text-pretty">{fill(t('alert.check_confirm'), { people: plural('alert.people', people, String(people)) })}</p>
          <div className="flex gap-2">
            <Button variant="primary" onClick={check}>
              {t('alert.check_now')}
            </Button>
            <Button onClick={() => setAsking(false)}>{t('action.cancel')}</Button>
          </div>
        </div>
      )}
      <RequestError error={actions.check.error ?? actions.update.error} />
    </div>
  );
}

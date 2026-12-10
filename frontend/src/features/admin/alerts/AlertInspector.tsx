import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';

import { alertKey, fetchAlert } from '../../../api/alerts';
import type { AlertDetail } from '../../../api/types';
import { buttonClass, IconButton } from '../../../components/Button';
import { ConfirmAction } from '../../../components/ConfirmAction';
import { ErrorState } from '../../../components/ErrorState';
import { Icon } from '../../../components/icons';
import { SkeletonBar } from '../../../components/Skeleton';
import { plural, t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { cadenceWords } from '../../mail/alertText';
import { agoLabel, whenLabel } from '../../mail/alertTime';
import { bodyFromAlert } from './alertDraft';
import { savedFilterWords } from './alertSentence';
import { sentenceOf } from './alertView';
import { pathName } from '../../workspace/treeModel';
import type { DashboardPlace } from './cardIndex';
import { EventList } from './EventList';
import { InspectorActions } from './InspectorActions';
import { NumberPanel } from './NumberPanel';
import { ProblemBlock } from './ProblemBlock';
import { RecipientList } from './RecipientList';
import { SentenceView } from './SentenceView';
import { useAlertActions } from './useAlertActions';
import { useManualCheck } from './useManualCheck';

export function InspectorSkeleton() {
  return (
    <div role="status" aria-label={t('state.loading')} aria-busy="true" className="flex flex-col gap-3 px-4 py-4">
      <SkeletonBar className="h-4 w-2/3" />
      <SkeletonBar className="w-1/2" />
      <SkeletonBar className="w-full" />
      <SkeletonBar className="w-5/6" />
      <SkeletonBar className="mt-2 h-20 w-full" />
    </div>
  );
}

function InspectorHead({ alert, place, onClose }: { alert: AlertDetail; place: DashboardPlace | undefined; onClose: (() => void) | undefined }) {
  const tags = savedFilterWords(alert.filter_labels, alert.filters);
  return (
    <header className="flex flex-col gap-1.5 px-4">
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-title font-semibold text-pretty">{alert.name}</h2>
        {onClose !== undefined && (
          <IconButton label={t('alert.close')} onClick={onClose}>
            <Icon name="close" size={16} />
          </IconButton>
        )}
      </div>
      {place !== undefined && (
        <Link to={`/dashboards/${String(place.dashboard.id)}`} className="text-label text-muted no-underline hover:text-ink">
          {`${pathName(place.path)} › ${place.dashboard.title}`}
        </Link>
      )}
      <SentenceView parts={sentenceOf(alert)} />
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <span key={tag.label} className="inline-flex h-5.5 items-center rounded-sm border border-seam px-2 text-label-small text-muted">
              {tag.label}: {tag.value}
            </span>
          ))}
        </div>
      )}
    </header>
  );
}

function MetaList({ alert, now, offset }: { alert: AlertDetail; now: Date; offset: string }) {
  const paused = alert.paused || alert.next_check_at === null;
  return (
    <dl className="mx-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 border-t border-seam pt-3.5 text-label">
      <dt className="text-muted">{paused ? t('alert.meta_paused') : t('alert.next_check')}</dt>
      <dd className="text-ink-2">{paused || alert.next_check_at === null ? t('alert.meta_paused') : whenLabel(alert.next_check_at, now, offset)}</dd>
      <dt className="text-muted">{t('alert.meta_check')}</dt>
      <dd className="text-ink-2">{cadenceWords(alert)}</dd>
      <dt className="text-muted">{t('alert.meta_repeat')}</dt>
      <dd className="text-ink-2">{alert.repeat === 'once' ? t('alert.repeat_once') : t('alert.repeat_daily')}</dd>
    </dl>
  );
}

interface FootProps {
  alert: AlertDetail;
  deleting: boolean;
  error: unknown;
  onDelete: () => void;
}

/** The message on its own, and the danger zone: "حذف التنبيه" says who it stops reaching and what goes with it. */
function InspectorFoot({ alert, deleting, error, onDelete }: FootProps) {
  const people = alert.recipients.filter((recipient) => !recipient.left).length;
  return (
    <>
      <div className="px-4">
        <Link to={`/settings/alerts/${String(alert.id)}/message`} className={`${buttonClass()} no-underline`}>
          <Icon name="eye" />
          {t('alert.preview_message')}
        </Link>
      </div>
      <section className="mx-4 flex flex-col gap-2 border-t border-seam pt-3.5">
        <ConfirmAction label={t('alert.delete')} question={t('alert.delete_question')} pending={deleting} error={error} onConfirm={onDelete} />
        <p className="text-label-small text-muted text-pretty">{fill(t('alert.delete_note'), { people: plural('alert.people', people, String(people)) })}</p>
      </section>
    </>
  );
}

interface AlertInspectorProps {
  id: number;
  /** Where the alert's dashboard sits in the tree, once the tree has loaded. */
  place: DashboardPlace | undefined;
  mailOn: boolean;
  now: Date;
  offset: string;
  /** Closes the sheet where the inspector is one. */
  onClose?: (() => void) | undefined;
}

/** The selected alert: sentence, number, actions, the problem if any, when it is checked, its events and its people. */
export function AlertInspector({ id, place, mailOn, now, offset, onClose }: AlertInspectorProps) {
  const navigate = useNavigate();
  const detail = useQuery({ queryKey: alertKey(id), queryFn: ({ signal }) => fetchAlert(id, signal) });
  const actions = useAlertActions(() => void navigate('/settings/alerts', { replace: true }));
  const check = useManualCheck();

  if (detail.isPending) {
    return <InspectorSkeleton />;
  }
  if (detail.isError) {
    return (
      <div className="px-4">
        <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />
      </div>
    );
  }
  const alert = detail.data;
  const runCheck = () => {
    check.start();
    actions.check.mutate(alert.id, { onSuccess: check.end, onError: () => check.end(null) });
  };

  return (
    <div className="flex animate-swap flex-col gap-4 py-4" key={alert.id}>
      <InspectorHead alert={alert} place={place} onClose={onClose} />
      <div className="mx-4">
        <NumberPanel
          value={alert.last_value}
          op={alert.op}
          limit={alert.limit}
          failed={alert.state === 'failed' && !alert.paused}
          note={alert.last_checked_at === null ? t('alert.never_checked') : fill(t('alert.checked_ago'), { ago: agoLabel(alert.last_checked_at, now) })}
          result={check.result}
        />
      </div>
      <InspectorActions alert={alert} mailOn={mailOn} checking={check.checking} onCheckStart={check.start} onChecked={check.end} />
      <ProblemBlock
        alert={alert}
        mailOn={mailOn}
        checking={check.checking}
        removing={actions.update.isPending}
        onCheck={runCheck}
        onRemove={(userId) => actions.update.mutate({ id: alert.id, body: bodyFromAlert(alert, { recipients: alert.recipients.map((person) => person.user_id).filter((other) => other !== userId) }) })}
      />
      <MetaList alert={alert} now={now} offset={offset} />
      <EventList alert={alert} events={alert.events} now={now} offset={offset} checking={check.checking} />
      <RecipientList alert={alert} />
      <InspectorFoot alert={alert} deleting={actions.remove.isPending} error={actions.remove.error} onDelete={() => actions.remove.mutate(alert.id)} />
    </div>
  );
}

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { fetchReport, reportKey } from '../../../api/reports';
import type { DashboardView, ReportDetail } from '../../../api/types';
import { buttonClass, IconButton } from '../../../components/Button';
import { ConfirmAction } from '../../../components/ConfirmAction';
import { ErrorState } from '../../../components/ErrorState';
import { RequestError } from '../../../components/form';
import { Icon } from '../../../components/icons';
import { SkeletonBar } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { usePeekDashboard } from '../../dashboards/useDashboard';
import { clockLabel, dayLabel, parseServerTime } from '../../mail/alertTime';
import { RecipientRoster } from '../../mail/RecipientRoster';
import { pathName } from '../../workspace/treeModel';
import type { DashboardPlace } from '../alerts/cardIndex';
import { SentenceView } from '../alerts/SentenceView';
import { InspectorControls } from './InspectorControls';
import { bodyFromReport, includedCards, queryCards } from './reportDraft';
import { ReportProblemBlock } from './ReportProblemBlock';
import { REPORTS_PATH, reportPath } from './reportPaths';
import { problemOf } from './reportProblem';
import { runInFlight } from './reportStatus';
import { coveredDates, filterTags, peopleWords, receiving, sentenceOf } from './reportWords';
import { RunHistory } from './RunHistory';
import { zoneDay } from './schedule';
import { useReportActions } from './useReportActions';
import { SENDING_POLL_MS } from './useReportList';

export function InspectorSkeleton() {
  return (
    <div role="status" aria-label={t('state.loading')} aria-busy="true" className="flex flex-col gap-3 px-4 py-4">
      <SkeletonBar className="h-4 w-2/3" />
      <SkeletonBar className="w-1/2" />
      <SkeletonBar className="w-full" />
      <SkeletonBar className="w-5/6" />
      <SkeletonBar className="mt-2 h-control w-full" />
    </div>
  );
}

interface HeadProps {
  report: ReportDetail;
  view: DashboardView | undefined;
  place: DashboardPlace | undefined;
  onClose: (() => void) | undefined;
}

function Head({ report, view, place, onClose }: HeadProps) {
  const tags = view === undefined ? [] : filterTags(view, report.filters);
  return (
    <header className="flex flex-col gap-1.5 px-4">
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-title font-semibold text-pretty">{report.name}</h2>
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
      <SentenceView parts={sentenceOf({ ...report, people: receiving(report) }, view)} />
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

function MetaList({ report, view, now, offset }: { report: ReportDetail; view: DashboardView | undefined; now: Date; offset: string }) {
  const next = report.paused || report.next_run_at === null ? null : parseServerTime(report.next_run_at);
  const cards = view === undefined ? null : fill(t('report.cards_of'), { shown: String(includedCards(view, report.hidden_widgets).length), total: String(queryCards(view).length) });
  return (
    <dl className="mx-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 border-t border-seam pt-3.5 text-label">
      <dt className="text-muted">{t('report.next_send')}</dt>
      <dd className="text-ink-2">{next === null ? t('report.paused') : `${dayLabel(next, now, offset)} ${clockLabel(next, offset)}`}</dd>
      <dt className="text-muted">{t('report.cards')}</dt>
      <dd className="text-ink-2">{cards ?? <SkeletonBar className="w-16" />}</dd>
    </dl>
  );
}

interface BodyProps {
  report: ReportDetail;
  view: DashboardView | undefined;
  places: ReadonlyMap<number, DashboardPlace>;
  mailOn: boolean;
  now: Date;
  offset: string;
  onClose: (() => void) | undefined;
}

/** The report once it is here; the dashboard may still be on its way, and what needs it waits. */
function Body({ report, view, places, mailOn, now, offset, onClose }: BodyProps) {
  const navigate = useNavigate();
  const actions = useReportActions(() => void navigate(REPORTS_PATH, { replace: true }));
  const [asking, setAsking] = useState(false);
  const sending = actions.send.isPending || runInFlight(report.last_run, now);
  const sendOff = !mailOn || report.paused || sending || view === undefined;
  const problem = problemOf(report, view, now);
  const people = peopleWords(receiving(report));
  const change = (patch: Parameters<typeof bodyFromReport>[2]) => {
    if (view !== undefined) {
      actions.update.mutate({ id: report.id, body: bodyFromReport(report, view, patch) });
    }
  };

  return (
    <div className="flex animate-swap flex-col gap-4 py-4">
      <Head report={report} view={view} place={places.get(report.dashboard_id)} onClose={onClose} />
      <InspectorControls
        report={report}
        covers={coveredDates(view, report.filters, zoneDay(now, offset))}
        sendOff={sendOff}
        pauseOff={!mailOn || sending || view === undefined || actions.update.isPending}
        asking={asking}
        onAsk={setAsking}
        onSend={() => {
          setAsking(false);
          actions.send.mutate(report.id);
        }}
        onPause={() => change({ paused: !report.paused })}
      />
      <div className="px-4 empty:hidden">
        <RequestError error={actions.send.error ?? actions.update.error} />
      </div>
      {problem !== null && !sending && (
        <ReportProblemBlock
          reportId={report.id}
          problem={problem}
          sendOff={sendOff}
          removing={actions.update.isPending}
          onResend={() => setAsking(true)}
          onRemove={(userId) => change({ recipients: report.recipients.map((person) => person.user_id).filter((other) => other !== userId) })}
        />
      )}
      <MetaList report={report} view={view} now={now} offset={offset} />
      <RunHistory runs={report.runs} view={view} now={now} offset={offset} />
      <RecipientRoster recipients={report.recipients} rejected={new Set(report.runs[0]?.rejected_user_ids ?? [])} />
      <div className="px-4">
        <Link to={reportPath(report.id, '/message')} className={`${buttonClass()} no-underline`}>
          <Icon name="eye" />
          {t('report.preview_message')}
        </Link>
      </div>
      <section className="mx-4 flex flex-col gap-2 border-t border-seam pt-3.5">
        <ConfirmAction label={t('report.delete')} question={t('report.delete_question')} pending={actions.remove.isPending} error={actions.remove.error} onConfirm={() => actions.remove.mutate(report.id)} />
        <p className="text-label-small text-muted text-pretty">{fill(t('report.delete_note'), { people })}</p>
      </section>
    </div>
  );
}

interface ReportInspectorProps {
  id: number;
  places: ReadonlyMap<number, DashboardPlace>;
  mailOn: boolean;
  now: Date;
  offset: string;
  /** Closes the sheet where the inspector is one. */
  onClose?: (() => void) | undefined;
}

/** The selected report: its sentence, the actions, the problem if any, its sends and its people. */
export function ReportInspector({ id, places, mailOn, now, offset, onClose }: ReportInspectorProps) {
  const detail = useQuery({
    queryKey: reportKey(id),
    queryFn: ({ signal }) => fetchReport(id, signal),
    refetchInterval: (query) => (runInFlight(query.state.data?.last_run ?? null, new Date()) ? SENDING_POLL_MS : false),
  });
  // Its own dashboard and no other: the filters' names and the cards' titles.
  const dashboard = usePeekDashboard(detail.data?.dashboard_id ?? 0, detail.isSuccess);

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
  return (
    <>
      {dashboard.isError && (
        <div className="px-4">
          <ErrorState error={dashboard.error} onRetry={() => void dashboard.refetch()} />
        </div>
      )}
      <Body report={detail.data} view={dashboard.data} places={places} mailOn={mailOn} now={now} offset={offset} onClose={onClose} />
    </>
  );
}

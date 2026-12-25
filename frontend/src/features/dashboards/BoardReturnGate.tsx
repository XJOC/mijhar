import { useQueryClient } from '@tanstack/react-query';
import { useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router';

import { Button } from '../../components/Button';
import { NotFound, RECOVERY_ACTION } from '../../components/ErrorState';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { findDashboard } from '../workspace/treeModel';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { boardVisit, type Arrival, type BoardEntry } from './boardReturn';
import { reviewBoard, type ReviewState } from './boardReturnAccess';
import { LINE_ACTION } from './cardTools';
import { DashboardSkeleton } from './DashboardSkeleton';
import { fill } from './drill';
import { PagePadding } from './PagePadding';

/** The way back to the board a mark was clicked on, by its name while the user may still see it. */
function BackAction({ sourceId, onBack }: { sourceId: number; onBack: () => void }) {
  const tree = useWorkspaceTree();
  const source = tree.data === undefined ? null : findDashboard(tree.data.projects, sourceId);
  return (
    <button type="button" className={`${LINE_ACTION} -ms-2.75 max-w-full`} onClick={onBack}>
      <Icon name="chevronForward" className="shrink-0 ltr:-scale-x-100" />
      <span className="truncate">{source === null ? t('linkReturn.back') : fill(t('linkReturn.back_to'), { title: source.dashboard.title })}</span>
    </button>
  );
}

function CheckedBoard({ arrival, children }: { arrival: Arrival; children: ReactNode }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { key } = useLocation();
  const exact = arrival.key === key;
  const destination = arrival.entry.side === 'destination';
  const [status, setStatus] = useState<{ visit: Arrival; phase: ReviewState }>();
  const stop = useRef<(() => void) | undefined>(undefined);
  const state = status?.visit === arrival ? status.phase : 'checking';
  const [attempt, setAttempt] = useState(0);
  const leave = useEffectEvent(() => {
    if (destination && exact) void navigate(-1);
    else void navigate('/', { replace: true });
  });

  useLayoutEffect(() => {
    stop.current = reviewBoard(client, arrival, (phase) => setStatus({ visit: arrival, phase }), leave);
    return () => {
      stop.current?.();
      // The auth guard can hide and later reveal the same mounted route.
      setStatus(undefined);
    };
  }, [client, arrival, attempt]);

  function back() {
    stop.current?.();
    setStatus(undefined);
    void navigate(-1);
  }

  function retry() {
    setStatus(undefined);
    setAttempt((n) => n + 1);
  }

  if (state === 'checking') return <DashboardSkeleton />;
  const showBack = destination && exact;
  const denied = !destination && arrival.entry.jump.rejected;
  const content = state === 'ready' ? children : (
    <PagePadding>
      <div role="alert" className="flex flex-wrap items-center gap-3 py-4 text-body">
        {t('linkReturn.failed')}
        <Button className={`${RECOVERY_ACTION} min-h-11!`} onClick={retry}>{t('action.retry')}</Button>
      </div>
    </PagePadding>
  );
  if (!showBack && !denied) return content;
  return (
    <div className="flex h-full min-w-0 flex-col max-phone:block max-phone:h-auto">
      {/* On the frame's own ground, above the page: it belongs to the visit and not to this board. */}
      <div className="flex flex-wrap items-center gap-3 bg-bg px-6 py-0.5 max-phone:px-3.5">
        {showBack && <BackAction sourceId={arrival.entry.jump.sourceId} onBack={back} />}
        {denied && <p role="alert" className="text-body text-ink">{t('linkReturn.unavailable')}</p>}
      </div>
      <div className="min-h-0 flex-1">{content}</div>
    </div>
  );
}

type GateProps = { id: number; children: (entry?: BoardEntry) => ReactNode };

export function BoardReturn({ id, children }: GateProps) {
  const client = useQueryClient();
  const location = useLocation();
  const replace = useNavigationType() === 'REPLACE';
  const [visit, setVisit] = useState(() => boardVisit(client, id, location, replace));
  if (visit.key !== location.key) {
    setVisit(boardVisit(client, id, location, replace, visit));
  }
  const { key, arrival } = visit;
  if (arrival === 'expired') {
    return <PagePadding><NotFound message={t('linkReturn.expired')} /></PagePadding>;
  }
  if (!arrival) return children();
  return (
    <CheckedBoard arrival={arrival}>
      {children(key === arrival.key ? arrival.entry : undefined)}
    </CheckedBoard>
  );
}

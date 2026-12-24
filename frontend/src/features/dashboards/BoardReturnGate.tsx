import { useQueryClient } from '@tanstack/react-query';
import { useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router';

import { Button } from '../../components/Button';
import { NotFound, RECOVERY_ACTION } from '../../components/ErrorState';
import { t } from '../../i18n';
import { boardVisit, type Arrival, type BoardEntry } from './boardReturn';
import { reviewBoard, type ReviewState } from './boardReturnAccess';
import { DashboardSkeleton } from './DashboardSkeleton';
import { PagePadding } from './PagePadding';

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
      <div className="flex flex-wrap items-center gap-3 border-b border-seam bg-panel px-6 py-2 max-phone:px-3.5">
        {showBack && (
          <Button className={`${RECOVERY_ACTION} min-h-11!`} onClick={back}>
            {t('linkReturn.back')}
          </Button>
        )}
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

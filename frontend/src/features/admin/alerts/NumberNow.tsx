import type { UseQueryResult } from '@tanstack/react-query';

import type { AlertPreview } from '../../../api/alerts';
import { canRetry, readErrorMessage } from '../../../api/errors';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { SkeletonBar } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { whenAt } from '../../mail/alertTime';
import type { AlertDraft } from './alertDraft';
import { distanceWords } from './alertView';
import { NumberPanel } from './NumberPanel';

interface NumberNowProps {
  query: UseQueryResult<AlertPreview>;
  /** The draft cannot be sent yet: no card, no limit, no column. */
  idle: boolean;
  draft: AlertDraft;
  /** The first check that would follow a save, for the line that says when a message would go. */
  firstCheck: Date;
  now: Date;
  offset: string;
}

/** Whether the condition holds for the number just fetched; for rows, any row at all. */
export function holdsNow(draft: Pick<AlertDraft, 'op' | 'limit'>, value: string): boolean {
  if (draft.op === 'rows') {
    return Number(value) > 0;
  }
  return distanceWords({ op: draft.op, limit: draft.limit, last_value: value })?.holds ?? false;
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <section aria-label={t('alert.number_now')} className="flex flex-col gap-2.5 rounded-md border border-seam-strong bg-panel px-4.5 pt-3.5 pb-4">
      <h2 className="text-label font-medium text-ink-2">{t('alert.number_now')}</h2>
      {children}
    </section>
  );
}

/** "الرقم الآن": the number fetched at this moment against the draft's limit, and what a save would do. */
export function NumberNow({ query, idle, draft, firstCheck, now, offset }: NumberNowProps) {
  if (idle) {
    return (
      <Shell>
        <p className="text-label text-muted text-pretty">{t('alert.now_idle')}</p>
      </Shell>
    );
  }
  if (query.isError) {
    return (
      <Shell>
        <div role="alert" className="flex flex-col items-start gap-2 text-label text-ink-2">
          <p className="flex items-start gap-1.5 text-pretty">
            <Icon name="warn" size={16} className="mt-0.5 shrink-0 text-down" />
            {readErrorMessage(query.error)}
          </p>
          {canRetry(query.error) && <Button onClick={() => void query.refetch()}>{t('action.retry')}</Button>}
        </div>
      </Shell>
    );
  }
  if (query.data === undefined) {
    return (
      <Shell>
        <div role="status" aria-label={t('state.loading')} className="flex flex-col gap-2.5">
          <SkeletonBar className="h-6 w-1/3" />
          <SkeletonBar className="h-2.5 w-full" />
          <SkeletonBar className="w-2/3" />
        </div>
      </Shell>
    );
  }
  const holds = holdsNow(draft, query.data.value);
  return (
    <Shell>
      <NumberPanel
        surface="panel"
        value={query.data.value}
        op={draft.op}
        limit={draft.op === 'rows' ? null : draft.limit}
        note={holds ? fill(t('alert.now_holds'), { when: whenAt(firstCheck, now, offset) }) : t('alert.now_not')}
      />
    </Shell>
  );
}

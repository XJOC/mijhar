import type { UseMutationResult } from '@tanstack/react-query';
import { useState } from 'react';

import type { CreatedPublicLink, DashboardView, FilterValues } from '../../../api/types';
import { ErrorState } from '../../../components/ErrorState';
import { SkeletonBar } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { frozenFilters } from '../../public/frozenFilters';
import { usePublicLinks } from '../../public/linkQueries';
import { useWorkspaceTree } from '../../workspace/useWorkspaceTree';
import { exposure } from './exposure';
import { PanelShell } from './PanelShell';
import { ShareCreate } from './ShareCreate';
import { ShareList } from './ShareList';
import { ShareReady } from './ShareReady';

function LoadingBody() {
  return (
    <div role="status" aria-busy="true" aria-label={t('share.loading')} className="flex flex-col gap-2.5">
      <SkeletonBar className="w-4/5" />
      <SkeletonBar className="w-1/2" />
      <SkeletonBar className="mt-1.5 w-11/12" />
      <SkeletonBar className="w-1/2" />
    </div>
  );
}

/** The list could not be read: nothing changed, and the links already made still work. */
function LinksError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-md border border-down-line bg-down-wash p-3 text-label text-ink-2">
      <h3 className="text-control font-semibold text-ink">{t('share.list_error_title')}</h3>
      <p>{t('share.list_error_text')}</p>
      <ErrorState error={error} onRetry={onRetry} />
    </div>
  );
}

/** The filters the link will fix: what is applied on screen, without the empty ones. */
function filledFilters(applied: FilterValues): FilterValues {
  return Object.fromEntries(Object.entries(applied).filter(([, values]) => values.length > 0));
}

interface ShareBodyProps {
  id: string;
  dashboard: DashboardView;
  /** The applied filters: a link fixes what is on screen, not a value typed and not yet applied. */
  applied: FilterValues;
  create: UseMutationResult<CreatedPublicLink, Error, FilterValues>;
  onClose: () => void;
}

/**
 * One body at a time: the link just made, else the dashboard's links, else the
 * way to make the first. "Make another" from the list opens the same create body.
 */
export function ShareBody({ id, dashboard, applied, create, onClose }: ShareBodyProps) {
  const links = usePublicLinks(dashboard.id);
  const databases = useWorkspaceTree().data?.databases ?? [];
  const [another, setAnother] = useState(false);
  const labelOf = (name: string) => dashboard.filters.find((filter) => filter.name === name)?.label || name;
  const existing = links.data ?? [];

  let key = 'list';
  let content;
  if (create.isSuccess) {
    key = 'ready';
    const finish = () => {
      create.reset();
      setAnother(false);
    };
    content = <ShareReady link={create.data} frozen={frozenFilters(create.data.filters, labelOf)} onDone={finish} />;
  } else if (links.isPending && !another) {
    key = 'loading';
    content = <LoadingBody />;
  } else if (links.isError && !another) {
    key = 'error';
    content = <LinksError error={links.error} onRetry={() => void links.refetch()} />;
  } else if (another || existing.length === 0) {
    key = 'create';
    content = (
      <ShareCreate
        found={exposure(dashboard, databases)}
        pending={create.isPending}
        error={create.error}
        onCreate={() => create.mutate(filledFilters(applied))}
        onCancel={existing.length === 0 ? onClose : () => setAnother(false)}
      />
    );
  } else {
    content = <ShareList links={existing} labelOf={labelOf} onNew={() => setAnother(true)} />;
  }
  const title = key === 'create' || key === 'ready' ? t('share.title_create') : t('share.title_list');
  return (
    <PanelShell id={id} title={title} subtitle={dashboard.title} bodyKey={key} onClose={onClose}>
      {content}
    </PanelShell>
  );
}

import { useLayoutEffect } from 'react';

import { NotFound } from '../../components/ErrorState';
import { QueryView } from '../../components/QueryView';
import { t } from '../../i18n';
import type { BoardEntry } from './boardReturn';
import { focusHeading, restorePosition } from './boardReturnFocus';
import { BoardReturnContext } from './drillContext';
import { DashboardContent } from './DashboardContent';
import { DashboardSkeleton } from './DashboardSkeleton';
import { PagePadding } from './PagePadding';
import type { useDashboard } from './useDashboard';

type ScreenProps = {
  dashboard: ReturnType<typeof useDashboard> | null;
  entry?: BoardEntry;
};

export function DashboardScreen({ dashboard, entry }: ScreenProps) {
  const ready = dashboard?.isSuccess;
  useLayoutEffect(() => {
    if (!entry || !ready) return;
    if (entry.side === 'source') return restorePosition(entry.jump);
    if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
    focusHeading();
  }, [entry, ready]);
  if (dashboard?.isSuccess) {
    const mark = entry?.side === 'source' ? entry.jump.mark : null;
    return (
      <BoardReturnContext value={mark}>
        <DashboardContent dashboard={dashboard.data} />
      </BoardReturnContext>
    );
  }
  // The content and its skeleton set their own padding and scroll; the other states sit in the page's padding.
  if (dashboard?.isPending) {
    return <DashboardSkeleton />;
  }
  return (
    <PagePadding>
      {dashboard ? (
        <QueryView query={dashboard}>{() => null}</QueryView>
      ) : (
        <NotFound message={t('page.not_found')} />
      )}
    </PagePadding>
  );
}

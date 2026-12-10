// "أضف إلى لوحة" on a question's page: pick a board they build, and its tab, and the card goes at its end.

import { useId, useState } from 'react';
import { useNavigate } from 'react-router';

import { placeQuestion, questionKeys } from '../../api/questions';
import type { DashboardView, Question, WorkspaceFolder } from '../../api/types';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { ErrorState } from '../../components/ErrorState';
import { inputClass, RequestError } from '../../components/form';
import { Icon } from '../../components/icons';
import { PickList, type PickItem } from '../../components/PickList';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { useMe } from '../auth/useMe';
import { LockLine } from '../dashboards/Lock';
import { hasTabs, TAB_PARAM } from '../dashboards/tabs';
import { dashboardQueryKey, usePeekDashboard } from '../dashboards/useDashboard';
import { useWorkspaceTree, WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { pathName } from '../workspace/treeModel';
import { buildableDashboards } from './access';
import { placing } from './placing';

function boards(projects: readonly WorkspaceFolder[], admin: boolean, question: Question): PickItem[] {
  const holding = new Set(question.dashboards.map((dashboard) => dashboard.id));
  return buildableDashboards(projects, admin).map(({ dashboard, path }) => ({
    id: dashboard.id,
    label: dashboard.title,
    detail: pathName(path),
    icon: <Icon name="grid" className="text-muted" />,
    note: holding.has(dashboard.id) ? t('question.already_there') : undefined,
  }));
}

function TabPick({ view, value, onChange }: { view: DashboardView; value: number; onChange: (tabId: number) => void }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-label text-muted">
        {t('tabs.card_tab')}
      </label>
      <select id={id} value={value} onChange={(event) => onChange(Number(event.target.value))} className={`${inputClass} bg-bg`}>
        {view.tabs.map((tab) => (
          <option key={tab.id} value={tab.id}>
            {tab.name}
          </option>
        ))}
      </select>
    </div>
  );
}

/** The picked board: its tab to choose, or why nothing can be added to it. Read when it is picked, for its tabs. */
function useTarget(dashboardId: number | null) {
  const query = usePeekDashboard(dashboardId ?? 0, dashboardId !== null);
  const [picked, setPicked] = useState<number | null>(null);
  const view = dashboardId === null ? undefined : query.data;
  const tabId = view === undefined || !hasTabs(view.tabs) ? null : (view.tabs.find((tab) => tab.id === picked)?.id ?? view.tabs[0]?.id ?? null);
  // A public link holds a builder off the whole board.
  return { query, view, tabId, setTab: setPicked, locked: view !== undefined && view.lock !== null };
}

export function AddToDashboardDialog({ question, onClose }: { question: Question; onClose: () => void }) {
  const admin = useMe().data?.role === 'admin';
  const projects = useWorkspaceTree().data?.projects ?? [];
  const navigate = useNavigate();
  const [chosen, setChosen] = useState<number | null>(null);
  const { query, view, tabId, setTab, locked } = useTarget(chosen);
  const items = boards(projects, admin, question);
  const add = useAdminMutation(
    (target: DashboardView) => placeQuestion(placing(target, question, tabId)),
    [questionKeys.all, WORKSPACE_TREE_KEY, ...(chosen === null ? [] : [dashboardQueryKey(chosen)])],
  );
  const ready = view !== undefined && !locked && !add.isPending;

  function submit() {
    if (!ready) {
      return;
    }
    add.mutate(view, {
      // The board opens on the new card, ringed, where it can be moved and sized.
      onSuccess: (card) => {
        const params = new URLSearchParams();
        if (tabId !== null) {
          params.set(TAB_PARAM, String(tabId));
        }
        if (card !== null) {
          params.set('card', String(card.id));
        }
        void navigate(`/dashboards/${String(view.id)}?${params.toString()}`);
      },
    });
  }

  return (
    <Dialog
      title={t('question.add_to_board_title').replace('{name}', question.title)}
      busy={add.isPending}
      onClose={onClose}
      onSubmit={submit}
      actions={
        <>
          <Button disabled={add.isPending} onClick={onClose}>
            {t('action.cancel')}
          </Button>
          <Button type="submit" variant="primary" disabled={!ready}>
            {add.isPending ? t('form.saving') : t('question.add_submit')}
          </Button>
        </>
      }
    >
      {items.length === 0 ? (
        <p className="text-control text-ink-2">{t('question.no_board_to_add')}</p>
      ) : (
        <PickList label={t('question.board_list')} items={items} chosen={chosen} onChoose={setChosen} />
      )}
      {chosen !== null && query.isPending && <Skeleton lines={2} />}
      {chosen !== null && query.isError && <ErrorState error={query.error} onRetry={() => void query.refetch()} />}
      {view !== undefined && locked && <LockLine>{t('lock.dashboard')}</LockLine>}
      {view !== undefined && !locked && tabId !== null && <TabPick view={view} value={tabId} onChange={setTab} />}
      <RequestError error={add.error} />
    </Dialog>
  );
}

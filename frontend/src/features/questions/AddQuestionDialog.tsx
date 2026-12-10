// "أضف سؤالاً محفوظاً" in the dashboard editor: pick one of the questions of the databases they use, and its card
// goes at the end of the open tab. The list is asked for when this opens.

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { placeQuestion, questionKeys, questionListQuery } from '../../api/questions';
import type { DashboardView, QuestionSummary, Tab, WorkspaceFolder } from '../../api/types';
import { Button } from '../../components/Button';
import { ChartTypeIcon } from '../../components/ChartTypeIcon';
import { Dialog } from '../../components/Dialog';
import { ErrorState } from '../../components/ErrorState';
import { RequestError } from '../../components/form';
import { PickList, type PickItem } from '../../components/PickList';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { useMe } from '../auth/useMe';
import { dashboardQueryKey } from '../dashboards/useDashboard';
import { useWorkspaceTree, WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { findFolder, pathName } from '../workspace/treeModel';
import { usesDatabase } from './access';
import { placing } from './placing';

export interface AddQuestionProps {
  dashboard: DashboardView;
  /** The open tab; null on a dashboard without tabs. */
  tab: Tab | null;
  /** The added question's title, or null when nothing was added. */
  onClose: (added: string | null) => void;
}

function items(questions: readonly QuestionSummary[], projects: readonly WorkspaceFolder[], dashboard: DashboardView): PickItem[] {
  const here = new Set(dashboard.widgets.map((widget) => widget.question?.id));
  return questions.map((question) => {
    const path = findFolder(projects, question.folder_id);
    return {
      id: question.id,
      label: question.title,
      detail: path === null ? '' : pathName(path),
      icon: <ChartTypeIcon type={question.chart_type} className="text-muted" />,
      note: here.has(question.id) ? t('question.on_this_board') : undefined,
    };
  });
}

/** The questions they may add, with the rest of the dialog's states in the list's place. */
function useQuestionsToAdd() {
  const admin = useMe().data?.role === 'admin';
  const tree = useWorkspaceTree();
  const query = useQuery(questionListQuery(null));
  const databases = tree.data?.databases ?? [];
  const offered = query.data?.filter((question) => usesDatabase(admin, databases, question.project_id));
  return { query, offered, projects: tree.data?.projects ?? [] };
}

export function AddQuestionDialog({ dashboard, tab, onClose }: AddQuestionProps) {
  const { query, offered, projects } = useQuestionsToAdd();
  const [chosen, setChosen] = useState<number | null>(null);
  const question = offered?.find((item) => item.id === chosen);
  const add = useAdminMutation(
    (picked: QuestionSummary) => placeQuestion(placing(dashboard, picked, tab?.id ?? null)),
    [dashboardQueryKey(dashboard.id), questionKeys.all, WORKSPACE_TREE_KEY],
  );

  function submit() {
    if (question !== undefined && !add.isPending) {
      add.mutate(question, { onSuccess: () => onClose(question.title) });
    }
  }

  return (
    <Dialog
      title={tab === null ? t('question.add_title') : t('question.add_title_tab').replace('{tab}', tab.name)}
      busy={add.isPending}
      onClose={() => onClose(null)}
      onSubmit={submit}
      actions={
        <>
          <Button disabled={add.isPending} onClick={() => onClose(null)}>
            {t('action.cancel')}
          </Button>
          <Button type="submit" variant="primary" disabled={question === undefined || add.isPending}>
            {add.isPending ? t('form.saving') : t('question.add_submit')}
          </Button>
        </>
      }
    >
      {query.isError && <ErrorState error={query.error} onRetry={() => void query.refetch()} />}
      {query.isPending && <Skeleton lines={5} />}
      {offered?.length === 0 && <p className="text-control text-ink-2 text-pretty">{t('question.none_to_add')}</p>}
      {offered !== undefined && offered.length > 0 && (
        <PickList label={t('question.list')} items={items(offered, projects, dashboard)} chosen={chosen} onChoose={setChosen} />
      )}
      <RequestError error={add.error} />
    </Dialog>
  );
}

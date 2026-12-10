import { useNavigate } from 'react-router';

import { createQuestion, questionKeys, updateQuestion } from '../../api/questions';
import type { Question, QuestionBody } from '../../api/types';
import { showToast } from '../../components/toast';
import { t } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { saveLastDatabase } from './startingDatabase';
import type { DraftSave } from './useCardDraft';
import type { WidgetForm } from './widgetInput';

/**
 * POST for a new question, PUT for a saved one, then its page. `check` holds the save while something beside the
 * form would be refused.
 */
export function useSaveQuestion(question: Question | null, build: (form: WidgetForm) => QuestionBody, check: () => boolean): DraftSave {
  const navigate = useNavigate();
  const save = useAdminMutation(
    (form: WidgetForm) => (question === null ? createQuestion(build(form)) : updateQuestion(question.id, build(form))),
    // Its cards draw its title and content, and their cached runs would answer with the old SQL.
    [questionKeys.all, questionKeys.runs, ['widgets'], ['dashboards'], WORKSPACE_TREE_KEY],
  );
  return {
    pending: save.isPending,
    error: save.error,
    run: (form) => {
      if (!check()) {
        return;
      }
      save.mutate(form, {
        onSuccess: (saved) => {
          saveLastDatabase(form.project_id);
          showToast({ text: t('question.was_saved') });
          if (saved !== null) {
            void navigate(`/questions/${String(saved.id)}`);
          }
        },
      });
    },
  };
}

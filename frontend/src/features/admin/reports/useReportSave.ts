import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router';

import { testReport, type ReportBody } from '../../../api/reports';
import { errorMessage } from '../../../api/errors';
import { t, type MessageKey } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { clockLabel } from '../../mail/alertTime';
import type { EditorNote } from '../EditorHeader';
import { previewBody } from './useReportPreview';
import { reportPath } from './reportPaths';
import { useReportActions } from './useReportActions';

interface SaveInput {
  editingId: number | null;
  body: ReportBody | null;
  problem: MessageKey | null;
  email: string;
  offset: string;
}

/**
 * Saving and the test send, and the one note under the header: a test that went, a request that failed, what is
 * missing, or that nothing is sent before the first save.
 */
export function useReportSave({ editingId, body, problem, email, offset }: SaveInput) {
  const navigate = useNavigate();
  const actions = useReportActions();
  // "أرسله إليّ تجريبياً": the draft goes to the admin who asks and to nobody else.
  const test = useMutation({ mutationFn: (draft: ReportBody) => testReport(draft) });
  const saving = editingId === null ? actions.create : actions.update;

  const save = () => {
    if (body === null) {
      return;
    }
    const done = (saved: { id: number }) => void navigate(reportPath(saved.id));
    if (editingId === null) {
      actions.create.mutate(body, { onSuccess: done });
    } else {
      actions.update.mutate({ id: editingId, body }, { onSuccess: done });
    }
  };

  let note: EditorNote = { tone: 'plain', text: editingId === null ? t('report.note_new') : '' };
  if (test.isSuccess) {
    note = { tone: 'ok', text: fill(t('alert.test_sent'), { email, time: clockLabel(new Date(test.submittedAt), offset) }) };
  } else if (saving.isError || test.isError) {
    note = { tone: 'problem', text: errorMessage(saving.error ?? test.error) };
  } else if (problem !== null) {
    note = { tone: 'problem', text: t(problem) };
  }
  return {
    note,
    save,
    saving: saving.isPending,
    sendTest: () => body !== null && test.mutate(previewBody(body)),
    testing: test.isPending,
  };
}

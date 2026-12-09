import { useNavigate } from 'react-router';

import type { AlertBody } from '../../../api/alerts';
import { errorMessage } from '../../../api/errors';
import { t, type MessageKey } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { clockLabel } from '../../mail/alertTime';
import { useAlertActions } from './useAlertActions';
import { useTestSend } from './useAlertPreview';

export interface EditorNote {
  tone: 'ok' | 'problem' | 'plain';
  text: string;
}

interface SaveInput {
  editingId: number | null;
  body: AlertBody | null;
  problem: MessageKey | null;
  email: string;
  offset: string;
}

/**
 * Saving and the test send, and the one note under the header that says what is going on: a test that went, a
 * request that failed, what is missing, or that nothing is checked before the first save.
 */
export function useEditorSave({ editingId, body, problem, email, offset }: SaveInput) {
  const navigate = useNavigate();
  const actions = useAlertActions();
  const test = useTestSend();
  const saving = editingId === null ? actions.create : actions.update;

  const save = () => {
    if (body === null) {
      return;
    }
    const done = (saved: { id: number }) => void navigate(`/settings/alerts/${String(saved.id)}`);
    if (editingId === null) {
      actions.create.mutate(body, { onSuccess: done });
    } else {
      actions.update.mutate({ id: editingId, body }, { onSuccess: done });
    }
  };

  let note: EditorNote = { tone: 'plain', text: editingId === null ? t('alert.note_new') : '' };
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
    sendTest: () => body !== null && test.mutate(body),
    testing: test.isPending,
  };
}

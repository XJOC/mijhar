import { useMutation } from '@tanstack/react-query';

import { apiSend } from '../../../api/client';
import type { ConnectionTestResult } from '../../../api/types';
import { t, type MessageKey } from '../../../i18n';
import { SuccessLine } from '../../auth/authUi';
import { testFailure } from './ProjectRequestError';

/** What a test follows: a press on its button, a save, or the page the database was added on. */
export type TestAfter = 'press' | 'save' | 'add';

const SAYS: Record<TestAfter, { running: MessageKey; ok: MessageKey; failed: MessageKey }> = {
  press: { running: 'projects.test_pending', ok: 'projects.test_ok', failed: 'projects.test_failed' },
  save: { running: 'projects.saved_testing', ok: 'projects.saved_ok', failed: 'projects.saved_failed' },
  add: { running: 'projects.added_testing', ok: 'projects.added_ok', failed: 'projects.added_failed' },
};

/**
 * Runs `SELECT 1` through the saved project, disabled or not, so a project
 * can be checked before it is turned on. It changes nothing, so no list is
 * refetched afterwards.
 */
export function useConnectionTest(projectId: number) {
  return useMutation<ConnectionTestResult | null, Error, TestAfter>({
    mutationFn: () => apiSend<ConnectionTestResult>('POST', `/admin/projects/${String(projectId)}/test`),
  });
}

interface TestResultProps {
  test: Pick<ReturnType<typeof useConnectionTest>, 'variables' | 'isPending' | 'isSuccess' | 'error'>;
  /** The address is typed on the screen, not held by a variable on the server. */
  fromScreen: boolean;
}

/** What came before the test and how it ended, in one sentence. */
export function TestResult({ test, fromScreen }: TestResultProps) {
  if (test.variables === undefined) {
    return null;
  }
  const says = SAYS[test.variables];
  if (test.isPending) {
    return <p role="status" className="text-label text-muted">{t(says.running)}</p>;
  }
  if (test.isSuccess) {
    return <SuccessLine>{t(says.ok)}</SuccessLine>;
  }
  return <p role="alert" className="text-control text-down text-pretty">{`${t(says.failed)} ${testFailure(test.error, fromScreen)}`}</p>;
}

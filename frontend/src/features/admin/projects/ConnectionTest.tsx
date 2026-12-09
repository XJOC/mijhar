import { useMutation } from '@tanstack/react-query';

import { apiSend } from '../../../api/client';
import type { ConnectionTestResult } from '../../../api/types';
import { Button } from '../../../components/Button';
import { t } from '../../../i18n';
import { AdminSection } from '../AdminPage';
import { ProjectRequestError } from './ProjectRequestError';

/**
 * Runs `SELECT 1` through the saved project, disabled or not, so a project
 * can be checked before it is turned on. It changes nothing, so no list is
 * refetched afterwards.
 */
export function ConnectionTest({ projectId, fromScreen }: { projectId: number; fromScreen: boolean }) {
  const test = useMutation({
    mutationFn: () => apiSend<ConnectionTestResult>('POST', `/admin/projects/${String(projectId)}/test`),
  });

  return (
    <AdminSection title={t('projects.test')}>
      <p className="text-control text-muted">{t(fromScreen ? 'projects.test_hint_screen' : 'projects.test_hint')}</p>
      <div className="flex flex-wrap items-center gap-2" aria-live="polite">
        <Button disabled={test.isPending} onClick={() => test.mutate()}>
          {t(test.isPending ? 'projects.test_pending' : 'projects.test')}
        </Button>
        {test.isSuccess && <span className="text-control text-up">{t('projects.test_ok')}</span>}
        <ProjectRequestError error={test.error} />
      </div>
    </AdminSection>
  );
}

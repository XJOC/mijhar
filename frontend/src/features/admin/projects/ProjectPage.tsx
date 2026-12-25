import { useEffect, useRef, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';

import { apiSend } from '../../../api/client';
import type { Project, ProjectFields } from '../../../api/types';
import { Button, buttonClass, WAITING } from '../../../components/Button';
import { NotFound } from '../../../components/ErrorState';
import { QueryView } from '../../../components/QueryView';
import { SkeletonBar } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { WORKSPACE_TREE_KEY } from '../../workspace/useWorkspaceTree';
import { AdminPage } from '../AdminPage';
import { adminKeys, useAdminMutation, useProjects } from '../adminQueries';
import { RowsLoading } from '../RowsLoading';
import { projectAddress } from './address';
import { ProjectForm } from './ProjectForm';
import { projectToForm } from './projectInput';
import { ProjectLines } from './ProjectLines';
import { TestResult, useConnectionTest } from './TestResult';

/** The name's place, then the sheet under it. */
function Loading() {
  return (
    <div className="flex max-w-5xl flex-col gap-5">
      <SkeletonBar className="mt-1.5 h-6 w-60 max-w-full" />
      <RowsLoading />
    </div>
  );
}

/** There is no GET for one project, so the page reads it from the list it shares with the projects screen. */
export function ProjectPage() {
  const id = Number(useParams().id);
  const projects = useProjects();
  return (
    <QueryView query={projects} loading={<Loading />} failed={t('projects.failed_title')}>
      {(data) => {
        const project = data.find((item) => item.id === id);
        return project === undefined ? (
          <NotFound message={t('state.not_found')} />
        ) : (
          <ProjectDetails key={project.id} project={project} others={data.filter((item) => item.id !== id)} />
        );
      }}
    </QueryView>
  );
}

/** What became of a database added a moment ago. It stands over the form and takes the focus, which was on the page before this one. */
function Arrival({ children }: { children: ReactNode }) {
  const news = useRef<HTMLDivElement>(null);
  useEffect(() => news.current?.focus(), []);
  return (
    <div ref={news} tabIndex={-1} className="rounded-sheet bg-panel px-5 py-3.5 outline-none max-phone:px-4">
      {children}
    </div>
  );
}

function ProjectDetails({ project, others }: { project: Project; others: readonly Project[] }) {
  const navigate = useNavigate();
  const added = (useLocation().state as { added?: boolean } | null)?.added === true;
  const test = useConnectionTest(project.id);
  const { mutate: runTest } = test;
  useEffect(() => {
    if (added) {
      runTest('add');
      // The news is told once, so a reload of the page does not tell it again.
      void navigate('.', { replace: true });
    }
  }, [added, runTest, navigate]);
  // Renaming a database changes the sidebar.
  const save = useAdminMutation(
    (body: ProjectFields) => apiSend<Project>('PUT', `/admin/projects/${String(project.id)}`, body),
    [adminKeys.projects, WORKSPACE_TREE_KEY],
  );
  const result = <TestResult test={test} fromScreen={project.connection !== null} />;

  return (
    <AdminPage
      title={project.name}
      lede={<bdi dir="ltr">{projectAddress(project)}</bdi>}
      action={project.is_active && <Link to={`/data/${String(project.id)}`} className={`${buttonClass()} no-underline`}>{t('projects.browse')}</Link>}
    >
      {test.variables === 'add' && <Arrival>{result}</Arrival>}
      <ProjectForm
        initial={projectToForm(project)}
        hasPassword={project.connection?.has_password ?? false}
        others={others}
        submitLabel={t('action.save')}
        pending={save.isPending}
        error={save.error}
        // The test goes through what is saved, so it waits for a save while something is typed.
        beside={(unsaved) => unsaved ? <span className="text-label text-muted">{t('projects.test_note')}</span> : (
          <>
            <Button aria-disabled={test.isPending} className={WAITING} onClick={() => !test.isPending && runTest('press')}>{t('projects.test')}</Button>
            {test.variables !== 'add' && result}
          </>
        )}
        onSubmit={(body, settle) => save.mutate({ ...body, is_active: project.is_active }, {
          onSuccess: (saved) => {
            if (saved !== null) {
              settle(saved);
              runTest('save');
            }
          },
        })}
      />
      <ProjectLines project={project} />
    </AdminPage>
  );
}

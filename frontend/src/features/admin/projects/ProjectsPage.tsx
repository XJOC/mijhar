import { Link } from 'react-router';

import type { Project } from '../../../api/types';
import { buttonClass } from '../../../components/Button';
import { EmptyBlock } from '../../../components/EmptyState';
import { Icon } from '../../../components/icons';
import { QueryView } from '../../../components/QueryView';
import { t, type MessageKey } from '../../../i18n';
import { Monogram } from '../../workspace/Monogram';
import { AdminPage } from '../AdminPage';
import { useProjects } from '../adminQueries';
import { revealSourceLink } from '../roles/ProtectedDatabase';
import { RowNote } from '../RowNote';
import { RowsLoading } from '../RowsLoading';
import { projectAddress } from './address';

function AddLink() {
  return (
    <Link to="/settings/databases/new" className={`${buttonClass('primary')} no-underline`}>
      <Icon name="plus" />
      {t('projects.add')}
    </Link>
  );
}

/** What keeps a database from running. One that runs says nothing. */
function projectNotes({ is_active, connection }: Project): MessageKey[] {
  const notes: MessageKey[] = [];
  if (!is_active) notes.push('projects.inactive');
  if (connection !== null && !connection.has_password) notes.push('projects.no_password');
  return notes;
}

const SOURCE_LINK = 'scroll-mt-16 scroll-mb-2 no-underline max-[320px]:scroll-mt-28';

/** One database: its name, which leads to its page from anywhere on the row, and how it is reached. */
function ProjectRow({ project }: { project: Project }) {
  const to = `/settings/databases/${String(project.id)}`;
  return (
    <li className="relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 px-5 py-3 transition-colors duration-150 ease-standard hover:bg-panel-2 has-[[data-row-link]:focus-visible]:outline-2 has-[[data-row-link]:focus-visible]:-outline-offset-2 has-[[data-row-link]:focus-visible]:outline-accent phone:grid-cols-[auto_minmax(0,1fr)_auto_auto] max-phone:px-4">
      <Monogram name={project.name} size="lg" />
      <div className="min-w-0 wrap-anywhere">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-body font-semibold">
          <Link to={to} data-row-link onFocus={(event) => revealSourceLink(event.currentTarget)} className={`${SOURCE_LINK} text-ink outline-none after:absolute after:inset-0`}>
            {project.name}
          </Link>
          {projectNotes(project).map((note) => <RowNote key={note}>{t(note)}</RowNote>)}
        </p>
        <bdi dir="ltr" className="block text-label text-muted rtl:text-end">{projectAddress(project)}</bdi>
      </div>
      {project.kind === 'mysql' && (
        <Link
          to={`${to}/fields`} onFocus={(event) => revealSourceLink(event.currentTarget)}
          className={`${SOURCE_LINK} relative z-1 inline-flex min-h-control items-center justify-self-start text-control font-medium text-accent-text hover:underline max-phone:col-start-2 max-phone:row-start-2`}
        >
          {t('fieldNav.title')}
          <span className="sr-only"> {project.name}</span>
        </Link>
      )}
      <Icon name="chevronForward" size={16} className="text-muted max-phone:col-start-3 max-phone:row-start-1 phone:col-start-4 rtl:rotate-180" />
    </li>
  );
}

/** The databases that are read from, a line each. A press opens one; adding is a page of its own. */
export function ProjectsPage() {
  const projects = useProjects();
  // With none, the way to add one is in the middle of the page.
  const some = projects.data !== undefined && projects.data.length > 0;
  return (
    <AdminPage title={t('admin.projects')} lede={t('projects.lede')} action={some && <AddLink />}>
      <QueryView query={projects} loading={<RowsLoading />} failed={t('projects.failed_title')}>
        {(data) => data.length === 0 ? (
          <EmptyBlock title={t('projects.empty')}>
            <AddLink />
          </EmptyBlock>
        ) : (
          <ul aria-label={t('projects.list')} className="divide-y divide-grid overflow-hidden rounded-sheet bg-panel">
            {data.map((project) => <ProjectRow key={project.id} project={project} />)}
          </ul>
        )}
      </QueryView>
    </AdminPage>
  );
}

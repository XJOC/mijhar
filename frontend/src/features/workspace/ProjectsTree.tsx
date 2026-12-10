import { useState } from 'react';
import { Link } from 'react-router';

import type { WorkspaceFolder } from '../../api/types';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { NEW_PROJECT_STATE } from '../browse/editing';
import type { RoutePlace } from './currentProject';
import { FilterField } from './FilterField';
import { BuildMark, FolderBranch, FolderContents, type TreeContext } from './FolderBranch';
import { groupHeadClass } from './navStyles';
import { filterProjects, FILTER_PROJECTS_OVER, folderKey, openPath } from './treeModel';
import { useOpen } from './useOpen';

/** "مشروع جديد": the home page opens the strip that makes one. */
function NewProject() {
  return (
    <Link
      to="/"
      state={NEW_PROJECT_STATE}
      aria-label={t('browse.new_project')}
      title={t('browse.new_project')}
      className="ms-auto grid size-tool shrink-0 place-items-center rounded-sm text-muted transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink max-phone:size-10"
    >
      <Icon name="plus" size={16} />
    </Link>
  );
}

interface ProjectsTreeProps {
  projects: readonly WorkspaceFolder[];
  place: RoutePlace;
  /** An admin makes projects, and the group's head offers it. */
  canCreate: boolean;
}

/**
 * The projects the person may see, each with its folders nested as deep as
 * they go. With one project its level is skipped: its name heads the group and
 * what is in it sits under it. Past eight projects a filter field heads the
 * group. The folders on the way to the open dashboard start open, and on a
 * folder page those above it: that folder's content is the page itself.
 */
export function ProjectsTree({ projects, place, canCreate }: ProjectsTreeProps) {
  const [text, setText] = useState('');
  const filtering = text.trim() !== '';
  const shown = filterProjects(projects, text);
  const way = openPath(projects, place);
  const open = useOpen(new Set([...way].filter((id) => id !== place.folderId).map(folderKey)), filtering);
  const context: TreeContext = { place, way, open, marks: !canCreate };
  const only = projects.length === 1 ? projects[0] : undefined;

  if (only !== undefined) {
    return (
      <section aria-label={only.name}>
        <div className={groupHeadClass}>
          <h2 className="min-w-0 truncate">
            <Link
              to={`/folders/${String(only.id)}`}
              aria-current={place.folderId === only.id ? 'page' : undefined}
              className="text-muted no-underline hover:text-ink aria-[current=page]:text-ink"
            >
              {only.name}
            </Link>
          </h2>
          {canCreate && <NewProject />}
          {context.marks && only.can_build === true && <span className="ms-auto"><BuildMark /></span>}
        </div>
        <FolderContents folder={only} context={context} hung={false} />
      </section>
    );
  }
  return (
    <section aria-label={t('tree.projects')}>
      <div className={groupHeadClass}>
        <h2>{t('tree.projects')}</h2>
        {canCreate && <NewProject />}
      </div>
      {projects.length === 0 && <p className="px-2.5 text-label text-muted">{t('workspace.empty')}</p>}
      {projects.length > FILTER_PROJECTS_OVER && <FilterField label={t('tree.filter_projects')} value={text} onChange={setText} />}
      {filtering && shown.length === 0 && <p className="px-2.5 py-2 text-label text-muted">{t('tree.no_match')}</p>}
      <ul>
        {shown.map((project) => (
          <li key={project.id}>
            <FolderBranch folder={project} context={context} top />
          </li>
        ))}
      </ul>
    </section>
  );
}

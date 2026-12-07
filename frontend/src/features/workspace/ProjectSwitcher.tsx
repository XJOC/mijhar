import { useNavigate } from 'react-router';

import type { WorkspaceProject } from '../../api/types';
import { Icon } from '../../components/icons';
import { Popover, popoverItemClass } from '../../components/Popover';
import { t } from '../../i18n';
import { projectLanding } from './currentProject';
import { initialOf } from './initial';

interface ProjectSwitcherProps {
  projects: WorkspaceProject[];
  current: WorkspaceProject;
  onChoose: (id: number) => void;
}

function Monogram({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-5.5 shrink-0 place-items-center rounded-sm bg-accent-wash text-label-small font-semibold text-accent-text"
    >
      {initialOf(name)}
    </span>
  );
}

const triggerClass =
  'flex h-8 min-w-0 items-center gap-2 rounded-sm ps-1.5 pe-2 text-control font-medium transition-colors duration-150 ease-standard hover:bg-panel-2';

/** The project on screen; with more than one, a menu to move to another. */
export function ProjectSwitcher({ projects, current, onChoose }: ProjectSwitcherProps) {
  const navigate = useNavigate();
  const name = <span className="truncate">{current.name}</span>;

  if (projects.length < 2) {
    return (
      <span className={`${triggerClass} hover:bg-transparent`}>
        <Monogram name={current.name} />
        {name}
      </span>
    );
  }
  return (
    <Popover
      triggerClassName={triggerClass}
      trigger={
        <>
          <Monogram name={current.name} />
          {name}
          <Icon name="updown" className="text-muted max-phone:hidden" />
          <span className="sr-only">{t('workspace.switch_project')}</span>
        </>
      }
    >
      {(close) => (
        <ul aria-label={t('workspace.switch_project')}>
          {projects.map((project) => (
            <li key={project.id}>
              <button
                type="button"
                aria-current={project.id === current.id ? 'true' : undefined}
                onClick={() => {
                  close();
                  onChoose(project.id);
                  const landing = projectLanding(project);
                  if (landing !== null) {
                    void navigate(landing);
                  }
                }}
                className={`${popoverItemClass} aria-[current=true]:text-ink`}
              >
                <Monogram name={project.name} />
                <span className="truncate">{project.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Popover>
  );
}

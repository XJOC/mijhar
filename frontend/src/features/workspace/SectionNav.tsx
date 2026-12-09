import { NavLink } from 'react-router';

import type { Me, WorkspaceProject } from '../../api/types';
import { Icon, type IconName } from '../../components/icons';
import { t, type MessageKey } from '../../i18n';
import { sectionIconClass, sectionItemClass } from './navStyles';

interface Section {
  to: string;
  label: MessageKey;
  icon: IconName;
}

const ADMIN_SECTIONS: Section[] = [
  { to: '/admin/users', label: 'admin.users', icon: 'users' },
  { to: '/admin/projects', label: 'admin.projects', icon: 'database' },
  { to: '/admin/permissions', label: 'admin.permissions', icon: 'lock' },
  { to: '/admin/dashboards', label: 'admin.dashboards', icon: 'grid' },
  { to: '/admin/alerts', label: 'admin.alerts', icon: 'bell' },
];

interface SectionNavProps {
  user: Me;
  project: WorkspaceProject | null;
}

/** The sections above the folders: the table explorer, and the admin screens for admins. */
export function SectionNav({ user, project }: SectionNavProps) {
  const sections: Section[] = [];
  if (project?.can_browse_tables === true) {
    sections.push({ to: `/projects/${String(project.id)}/tables`, label: 'workspace.tables', icon: 'table' });
  }
  if (user.role === 'admin') {
    sections.push(...ADMIN_SECTIONS);
  }
  if (sections.length === 0) {
    return null;
  }
  return (
    <ul className="flex flex-col">
      {sections.map((section) => (
        <li key={section.to}>
          <NavLink to={section.to} className={sectionItemClass}>
            <Icon name={section.icon} className={sectionIconClass} />
            {t(section.label)}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

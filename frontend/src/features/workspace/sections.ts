import type { Me, WorkspaceProject, WorkspaceTree } from '../../api/types';
import type { IconName } from '../../components/icons';
import type { MessageKey } from '../../i18n';
import type { SectionId } from './pageLayout';

export interface Section {
  id: SectionId;
  /** Always the section's first page, the current one included. */
  to: string;
  label: MessageKey;
  icon: IconName;
}

export const SECTIONS: readonly Section[] = [
  { id: 'home', to: '/', label: 'nav.home', icon: 'home' },
  { id: 'dashboards', to: '/dashboards', label: 'nav.dashboards', icon: 'grid' },
  { id: 'data', to: '/data', label: 'nav.data', icon: 'database' },
  { id: 'settings', to: '/settings', label: 'nav.settings', icon: 'settings' },
];

/** The databases whose tables the person may browse. */
export function browsableProjects(tree: WorkspaceTree | undefined): WorkspaceProject[] {
  return tree?.projects.filter((project) => project.can_browse_tables) ?? [];
}

/**
 * Data shows only to a person who may browse the tables of at least one
 * project, settings only to admins. Until the tree has loaded, data waits.
 */
export function visibleSections(user: Me, tree: WorkspaceTree | undefined): Section[] {
  return SECTIONS.filter((section) => {
    if (section.id === 'data') {
      return browsableProjects(tree).length > 0;
    }
    return section.id !== 'settings' || user.role === 'admin';
  });
}

import type { WorkspaceProject, WorkspaceTree } from '../../api/types';

/** The databases whose tables the person may browse. */
export function browsableProjects(tree: WorkspaceTree | undefined): WorkspaceProject[] {
  return tree?.projects.filter((project) => project.can_browse_tables) ?? [];
}

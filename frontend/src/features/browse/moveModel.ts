import type { Widget, WorkspaceFolder, WorkspaceProject } from '../../api/types';

export interface FolderChoice {
  folder: WorkspaceFolder;
  /** The folder the dashboard already sits in: shown, but not chosen. */
  current: boolean;
}

export interface ProjectChoices {
  project: WorkspaceProject;
  folders: FolderChoice[];
}

function holds(value: string, needle: string): boolean {
  return value.toLocaleLowerCase().includes(needle);
}

/**
 * The folders a dashboard can move to, grouped under their project. The text
 * matches folder names, and a project whose name matches keeps all its folders.
 * A project left with none is dropped.
 */
export function moveChoices(projects: readonly WorkspaceProject[], currentFolderId: number, text: string): ProjectChoices[] {
  const needle = text.trim().toLocaleLowerCase();
  return projects.flatMap((project): ProjectChoices[] => {
    const wholeProject = needle === '' || holds(project.name, needle);
    const folders = project.folders
      .filter((folder) => wholeProject || holds(folder.name, needle))
      .map((folder) => ({ folder, current: folder.id === currentFolderId }));
    return folders.length === 0 ? [] : [{ project, folders }];
  });
}

/** The cards that read from `projectId`'s database: the ones that keep reading it once the dashboard has moved away. */
export function cardsReading(widgets: readonly Pick<Widget, 'project_id' | 'chart_type'>[], projectId: number): number {
  return widgets.filter((widget) => widget.project_id === projectId && widget.chart_type !== 'text' && widget.chart_type !== 'heading').length;
}

import type { WorkspaceFolder } from '../../api/types';

export interface FolderChoice {
  id: number;
  name: string;
  /** 0 for a project. */
  depth: number;
  /** Where the thing already is: shown, but not chosen. */
  current: boolean;
}

interface ChoiceOptions {
  /** The folder the thing already sits in; null for a project. */
  current: number | null;
  /** A folder left out with everything under it: one cannot move into itself. */
  without?: number | null;
  /** Folder names holding it, with the folders above them so the place reads; a match keeps what is under it. */
  text?: string;
}

function holds(value: string, needle: string): boolean {
  return value.toLocaleLowerCase().includes(needle);
}

/** The folders a dashboard or a folder can move to, as a tree flattened in order and indented by depth. */
export function folderChoices(projects: readonly WorkspaceFolder[], { current, without = null, text = '' }: ChoiceOptions): FolderChoice[] {
  const needle = text.trim().toLocaleLowerCase();
  const walk = (folder: WorkspaceFolder, depth: number, kept: boolean): FolderChoice[] => {
    if (folder.id === without) {
      return [];
    }
    const matches = kept || needle === '' || holds(folder.name, needle);
    const inside = folder.folders.flatMap((inner) => walk(inner, depth + 1, matches));
    return matches || inside.length > 0 ? [{ id: folder.id, name: folder.name, depth, current: folder.id === current }, ...inside] : [];
  };
  return projects.flatMap((project) => walk(project, 0, false));
}

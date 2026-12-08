import { useState } from 'react';
import { useLocation } from 'react-router';

import { pickProject, readChosenProject, routePlace, saveChosenProject } from './currentProject';
import { useWorkspaceTree } from './useWorkspaceTree';

/** The workspace tree, the project on screen, and a way to pick another one. */
export function useCurrentProject() {
  const tree = useWorkspaceTree();
  const { pathname, search } = useLocation();
  const [chosen, setChosen] = useState(readChosenProject);
  const place = routePlace(pathname, search);
  const project = tree.data === undefined ? null : pickProject(tree.data.projects, place, chosen);

  function choose(id: number) {
    setChosen(id);
    saveChosenProject(id);
  }

  return { tree, project, dashboardId: place.dashboardId, choose };
}

export type CurrentProject = ReturnType<typeof useCurrentProject>;

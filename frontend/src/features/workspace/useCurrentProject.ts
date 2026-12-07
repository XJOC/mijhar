import { useState } from 'react';
import { useMatch } from 'react-router';

import { pickProject, readChosenProject, saveChosenProject } from './currentProject';
import { useWorkspaceTree } from './useWorkspaceTree';

function routeId(raw: string | undefined): number | null {
  const id = Number(raw);
  return raw !== undefined && Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** The workspace tree, the project on screen, and a way to pick another one. */
export function useCurrentProject() {
  const tree = useWorkspaceTree();
  const onDashboard = useMatch('/dashboards/:id');
  const inProject = useMatch('/projects/:id/*');
  const [chosen, setChosen] = useState(readChosenProject);
  const place = { dashboardId: routeId(onDashboard?.params.id), projectId: routeId(inProject?.params.id) };
  const project = tree.data === undefined ? null : pickProject(tree.data.projects, place, chosen);

  function choose(id: number) {
    setChosen(id);
    saveChosenProject(id);
  }

  return { tree, project, dashboardId: place.dashboardId, choose };
}

export type CurrentProject = ReturnType<typeof useCurrentProject>;

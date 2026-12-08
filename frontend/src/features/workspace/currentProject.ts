import { matchPath } from 'react-router';

import type { WorkspaceProject } from '../../api/types';

const STORAGE_KEY = 'mijhar.project';

/** What the route says about the project on screen. */
export interface RoutePlace {
  dashboardId: number | null;
  projectId: number | null;
}

const DASHBOARD_ROUTES = ['/dashboards/:id', '/admin/dashboards/:id', '/admin/dashboards/:id/widgets/new'];
// The card editor's own id is the card's, so the dashboard it was opened from
// rides in the query. A card may read another project than its dashboard's;
// the switcher still follows the dashboard, and the editor shows the card's.
const CARD_EDITOR = '/admin/widgets/:id';

// Parsed as the card editor page parses `?dashboard=`, so both agree on it.
// A missing value reads as NaN or 0, which the check turns away.
function positiveId(raw: string | null | undefined): number | null {
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function dashboardOf(pathname: string, search: string): number | null {
  if (matchPath(CARD_EDITOR, pathname) !== null) {
    return positiveId(new URLSearchParams(search).get('dashboard'));
  }
  const match = DASHBOARD_ROUTES.map((pattern) => matchPath(pattern, pathname)).find((item) => item !== null);
  return positiveId(match?.params.id);
}

/** The dashboard or project a URL names; an id that is not a positive integer names none. */
export function routePlace(pathname: string, search: string): RoutePlace {
  return {
    dashboardId: dashboardOf(pathname, search),
    projectId: positiveId(matchPath('/projects/:id/*', pathname)?.params.id),
  };
}

/** The project holding a dashboard, with the folder it sits in. */
export function findDashboard(projects: readonly WorkspaceProject[], dashboardId: number) {
  for (const project of projects) {
    for (const folder of project.folders) {
      const dashboard = folder.dashboards.find((item) => item.id === dashboardId);
      if (dashboard !== undefined) {
        return { project, folder, dashboard };
      }
    }
  }
  return null;
}

/**
 * The project the tree shows: the one the route is inside, else the one the
 * user last picked, else the first. The route wins so a shared link always
 * opens with its own project's tree.
 */
export function pickProject(
  projects: readonly WorkspaceProject[],
  place: RoutePlace,
  chosen: number | null,
): WorkspaceProject | null {
  const fromDashboard = place.dashboardId === null ? null : findDashboard(projects, place.dashboardId)?.project;
  const byId = (id: number | null) => (id === null ? undefined : projects.find((project) => project.id === id));
  return fromDashboard ?? byId(place.projectId) ?? byId(chosen) ?? projects[0] ?? null;
}

/** Where picking a project goes: its first dashboard, else its tables, else nowhere. */
export function projectLanding(project: WorkspaceProject): string | null {
  const first = project.folders.flatMap((folder) => folder.dashboards)[0];
  if (first !== undefined) {
    return `/dashboards/${String(first.id)}`;
  }
  return project.can_browse_tables ? `/projects/${String(project.id)}/tables` : null;
}

// Storage can be blocked; the pick then lasts for this visit only.
export function readChosenProject(): number | null {
  try {
    const value = Number(window.localStorage.getItem(STORAGE_KEY));
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export function saveChosenProject(id: number) {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(id));
  } catch {
    // Kept in memory by the caller.
  }
}

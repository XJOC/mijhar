import { matchPath } from 'react-router';

import type { WorkspaceProject } from '../../api/types';

/** What the route says about where the person is. */
export interface RoutePlace {
  dashboardId: number | null;
  /** The database a table page or the editor's table choice names. */
  projectId: number | null;
  /** The table a table page names, as written in the address. */
  table: string | null;
  /** The project whose page (`/projects/:id`) is open. */
  browseProjectId: number | null;
  /** The folder whose page (`/folders/:id`) is open. */
  folderId: number | null;
}

const DASHBOARD_ROUTES = ['/dashboards/:id', '/dashboards/:id/rows', '/dashboards/:id/edit', '/dashboards/:id/cards/new'];
// The card editor's own id is the card's, so the dashboard it was opened from
// rides in the query. A card may read another project than its dashboard's;
// the column still follows the dashboard, and the editor shows the card's.
const CARD_EDITOR = '/cards/:id/edit';
const NEW_CARD_FROM_TABLE = '/editor/new';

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

function projectOf(pathname: string, search: string): number | null {
  if (matchPath(NEW_CARD_FROM_TABLE, pathname) !== null) {
    return positiveId(new URLSearchParams(search).get('project'));
  }
  return positiveId(matchPath('/data/:id/*', pathname)?.params.id);
}

// The pathname keeps what the address bar holds, so a table's name arrives
// encoded; a name that is not valid encoding is left as it came.
function decoded(value: string | undefined): string | null {
  if (value === undefined) {
    return null;
  }
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** The dashboard, folder, project or database a URL names; an id that is not a positive integer names none. */
export function routePlace(pathname: string, search: string): RoutePlace {
  return {
    dashboardId: dashboardOf(pathname, search),
    projectId: projectOf(pathname, search),
    table: decoded(matchPath('/data/:id/:table', pathname)?.params.table),
    browseProjectId: positiveId(matchPath('/projects/:id', pathname)?.params.id),
    folderId: positiveId(matchPath('/folders/:id', pathname)?.params.id),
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

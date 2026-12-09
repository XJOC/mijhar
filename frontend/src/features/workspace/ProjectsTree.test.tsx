import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';

import type { WorkspaceProject } from '../../api/types';
import { t } from '../../i18n';
import type { RoutePlace } from './currentProject';
import { Favorites } from './Favorites';
import { ProjectsTree } from './ProjectsTree';

const SHOWN = { card_count: 2, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] };
const NOWHERE: RoutePlace = { dashboardId: null, projectId: null, table: null, browseProjectId: null, folderId: null };

function project(id: number, folders: Array<[number, string, Array<[number, string]>]>): WorkspaceProject {
  return {
    id,
    name: `Project ${String(id)}`,
    slug: `p${String(id)}`,
    can_browse_tables: false,
    folders: folders.map(([folderId, name, dashboards]) => ({
      id: folderId,
      name,
      dashboards: dashboards.map(([dashboardId, title]) => ({ id: dashboardId, title, ...SHOWN })),
    })),
  };
}

function render(projects: WorkspaceProject[], place: Partial<RoutePlace> = {}) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <ProjectsTree projects={projects} place={{ ...NOWHERE, ...place }} />
    </MemoryRouter>,
  );
}

const two = [
  project(1, [[10, 'Sales', [[100, 'Monthly']]], [11, 'Ops', [[110, 'Shipping']]]]),
  project(2, [[20, 'Stock', [[200, 'Moves']]]]),
];

it('lists the folders of the open dashboard\'s project, and the dashboards of its folder only', () => {
  const html = render(two, { dashboardId: 100 });
  expect(html).toContain('Sales');
  expect(html).toContain('Ops');
  expect(html).toContain('Monthly');
  expect(html).not.toContain('Shipping');
  expect(html).not.toContain('Stock');
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
});

it('lists no dashboards while none is open, even in the open project', () => {
  const html = render(two, { browseProjectId: 1 });
  expect(html).toContain('Sales');
  expect(html).not.toContain('Monthly');
  expect(html).not.toContain('Shipping');
});

it('closes every project when the person is in none', () => {
  const html = render(two);
  expect(html).toContain('Project 1');
  expect(html).not.toContain('Sales');
});

it('marks the project page and the folder page as the current place', () => {
  expect(render(two, { browseProjectId: 1 })).toMatch(/aria-current="page"[^>]*href="\/projects\/1"/);
  expect(render(two, { folderId: 11 })).toMatch(/aria-current="page"[^>]*href="\/folders\/11"/);
});

it('draws the path to the open dashboard in the accent', () => {
  expect(render(two, { dashboardId: 100 })).toContain('after:bg-accent-text');
});

it('keeps the chevron a separate button that says which project it opens', () => {
  const html = render(two);
  expect(html).toContain(t('tree.expand').replace('{name}', 'Project 1'));
  expect(html).toContain('aria-expanded="false"');
});

it('skips the project level with one project and puts its name over the folders', () => {
  const html = render([two[0] as WorkspaceProject]);
  expect(html).toContain('Project 1');
  expect(html).toContain('Sales');
  expect(html).toContain('Ops');
  expect(html).not.toContain('aria-expanded');
});

it('shows the filter field only past eight projects', () => {
  const many = Array.from({ length: 9 }, (_, index) => project(index + 1, []));
  expect(render(many)).toContain(t('tree.filter_projects'));
  expect(render(many.slice(0, 8))).not.toContain(t('tree.filter_projects'));
});

it('says so when there are no projects', () => {
  expect(render([])).toContain(t('workspace.empty'));
});

it('lists the starred dashboards under their own heading, and nothing when none is starred', () => {
  const starred = project(3, [[30, 'Docs', [[300, 'Starred one']]]]);
  const dashboard = starred.folders[0]?.dashboards[0];
  if (dashboard === undefined) {
    throw new Error('fixture');
  }
  dashboard.favorite = true;
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <Favorites projects={[...two, starred]} />
    </MemoryRouter>,
  );
  expect(html).toContain('Starred one');
  expect(html).toContain(t('home.favorites'));
  expect(renderToStaticMarkup(<MemoryRouter><Favorites projects={two} /></MemoryRouter>)).toBe('');
});

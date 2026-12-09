import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';

import type { WorkspaceFolder } from '../../api/types';
import { t } from '../../i18n';
import type { RoutePlace } from './currentProject';
import { Favorites } from './Favorites';
import { ProjectsTree } from './ProjectsTree';

const SHOWN = { card_count: 2, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] };
const NOWHERE: RoutePlace = { dashboardId: null, projectId: null, table: null, folderId: null };

function folder(id: number, name: string, folders: WorkspaceFolder[] = [], dashboards: Array<[number, string]> = []): WorkspaceFolder {
  return { id, name, path_only: false, folders, dashboards: dashboards.map(([dashboardId, title]) => ({ id: dashboardId, title, ...SHOWN })) };
}

function render(projects: WorkspaceFolder[], place: Partial<RoutePlace> = {}, canCreate = false) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <ProjectsTree projects={projects} place={{ ...NOWHERE, ...place }} canCreate={canCreate} />
    </MemoryRouter>,
  );
}

const two = [
  folder(1, 'Project 1', [folder(10, 'Sales', [folder(12, 'North', [folder(13, 'Riyadh', [], [[130, 'City']])])], [[100, 'Monthly']]), folder(11, 'Ops', [], [[110, 'Shipping']])]),
  folder(2, 'Project 2', [folder(20, 'Stock', [], [[200, 'Moves']])]),
];

it('opens every folder down to the open dashboard, and lists the dashboards of its folder only', () => {
  const html = render(two, { dashboardId: 130 });
  expect(html).toContain('Sales');
  expect(html).toContain('North');
  expect(html).toContain('Riyadh');
  expect(html).toContain('City');
  expect(html).not.toContain('Monthly');
  expect(html).not.toContain('Shipping');
  expect(html).not.toContain('Stock');
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
});

it('lists no dashboards while none is open, even in an open folder', () => {
  const html = render(two, { folderId: 1 });
  expect(html).toContain('Sales');
  expect(html).not.toContain('Monthly');
  expect(html).not.toContain('Shipping');
});

it('closes every project when the person is in none', () => {
  const html = render(two);
  expect(html).toContain('Project 1');
  expect(html).not.toContain('Sales');
});

it('marks the folder page as the current place, at any depth', () => {
  expect(render(two, { folderId: 1 })).toMatch(/aria-current="page"[^>]*href="\/folders\/1"/);
  expect(render(two, { folderId: 13 })).toMatch(/aria-current="page"[^>]*href="\/folders\/13"/);
});

it('draws the path to the open dashboard in the accent', () => {
  expect(render(two, { dashboardId: 130 })).toContain('after:bg-accent-text');
});

it('gives a chevron to a folder with folders in it, and none to one without', () => {
  const html = render(two, { folderId: 1 });
  expect(html).toContain(t('tree.expand').replace('{name}', 'Sales'));
  expect(html).not.toContain(t('tree.expand').replace('{name}', 'Ops'));
  expect(html).toContain(t('tree.collapse').replace('{name}', 'Project 1'));
});

it('counts the dashboards of a folder with those under it', () => {
  const html = render(two, { folderId: 1 });
  expect(html).toMatch(/Project 1<\/span><span[^>]*>3<\/span>/);
});

it('skips the project level with one project and puts its name over the folders', () => {
  const html = render([two[0] as WorkspaceFolder]);
  expect(html).toContain('Project 1');
  expect(html).toContain('Sales');
  expect(html).toContain('Ops');
  expect(html).not.toContain(t('tree.expand').replace('{name}', 'Project 1'));
});

it('shows the filter field only past eight projects', () => {
  const many = Array.from({ length: 9 }, (_, index) => folder(index + 1, `P${String(index)}`));
  expect(render(many)).toContain(t('tree.filter_projects'));
  expect(render(many.slice(0, 8))).not.toContain(t('tree.filter_projects'));
});

it('says so when there are no projects, and offers an admin a new one', () => {
  expect(render([])).toContain(t('workspace.empty'));
  expect(render([])).not.toContain(t('browse.new_project'));
  expect(render([], {}, true)).toContain(t('browse.new_project'));
});

it('lists the starred dashboards at any depth, and nothing when none is starred', () => {
  const starred = folder(3, 'Project 3', [folder(30, 'Docs', [folder(31, 'Deep', [], [[300, 'Starred one']])])]);
  const dashboard = starred.folders[0]?.folders[0]?.dashboards[0];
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

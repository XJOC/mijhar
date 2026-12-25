import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';

import type { WorkspaceFolder } from '../../api/types';
import { t } from '../../i18n';
import type { RoutePlace } from './currentProject';
import { Favorites } from './Favorites';
import { ProjectsTree } from './ProjectsTree';

const SHOWN = { card_count: 2, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] };
const NOWHERE: RoutePlace = { dashboardId: null, projectId: null, folderId: null };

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
  folder(1, 'Project 1', [folder(10, 'Sales', [folder(12, 'North', [folder(13, 'Riyadh', [], [[130, 'City']])])], [[100, 'Monthly']]), folder(11, 'Ops', [], [[110, 'Shipping']]), folder(14, 'Empty')]),
  folder(2, 'Project 2', [folder(20, 'Stock', [], [[200, 'Moves']])]),
];

const opens = (name: string) => `aria-label="${t('tree.expand').replace('{name}', name)}"`;
const closes = (name: string) => `aria-label="${t('tree.collapse').replace('{name}', name)}"`;

it('opens every folder down to the open dashboard, each listing its folders then its dashboards', () => {
  const html = render(two, { dashboardId: 130 });
  expect(html).toContain('City');
  expect(html.indexOf('North')).toBeLessThan(html.indexOf('Monthly'));
  expect(html).not.toContain('Shipping');
  expect(html).not.toContain('Stock');
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
});

it('on a folder page opens what is above the folder, never the folder itself', () => {
  const html = render(two, { folderId: 12 });
  expect(html).toContain(closes('Project 1'));
  expect(html).toContain(closes('Sales'));
  expect(html).toContain(opens('North'));
  expect(html).toContain('Monthly');
  expect(html).not.toContain('Riyadh');
  expect(render(two, { folderId: 1 })).not.toContain('Sales');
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

it('marks the open dashboard, and only it, as the current place', () => {
  const html = render(two, { dashboardId: 130 });
  expect(html).toMatch(/aria-current="page"[^>]*href="\/dashboards\/130"/);
  expect(html.split('aria-current=')).toHaveLength(2);
});

it('gives a chevron to every row with folders or dashboards, open or not, and none to an empty one', () => {
  const html = render(two, { folderId: 10 });
  expect(html).toContain(closes('Project 1'));
  expect(html).toContain(opens('Project 2'));
  expect(html).toContain(opens('Sales'));
  expect(html).toContain(opens('Ops'));
  expect(html).not.toContain(opens('Empty'));
});

it('counts the dashboards of a folder with those under it', () => {
  expect(render(two)).toMatch(/Project 1(?:<\/span>)+<span[^>]*>3<\/span>/);
});

it('skips the project level with one project and puts its name over the folders', () => {
  const html = render([two[0] as WorkspaceFolder]);
  expect(html).toContain('Project 1');
  expect(html).toContain('Sales');
  expect(html).toContain('Ops');
  expect(html).not.toContain(t('tree.expand').replace('{name}', 'Project 1'));
});

it('lists the single project\'s own dashboards, except on its own page, which shows them', () => {
  const only = [folder(1, 'Project 1', [folder(10, 'Sales', [], [[100, 'Monthly']])], [[90, 'Overview']])];
  for (const place of [{}, { dashboardId: 90 }, { folderId: 10 }]) {
    expect(render(only, place)).toContain('Overview');
  }
  expect(render(only, { folderId: 1 })).not.toContain('Overview');
  expect(render(only, { folderId: 1 })).toContain(opens('Sales'));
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

it('reserves the full phone toggle width before project and folder links', () => {
  const html = render(two, { folderId: 12 });
  const links = html.match(/<a [^>]*>/g) ?? [];
  const buttons = html.match(/<button [^>]*>/g) ?? [];
  for (const [id, name] of [[1, 'Project 1'], [10, 'Sales']] as const) {
    const link = links.find((tag) => tag.includes(`href="/folders/${String(id)}"`));
    const toggle = buttons.find((tag) => tag.includes(closes(name)));
    expect(link).toContain('max-phone:ps-11');
    expect(toggle).toContain('max-phone:size-11');
    expect(toggle).toContain('start-0');
  }
});

it('offers search inside a single project with enough dashboards in collapsed folders', () => {
  const boards = Array.from({ length: 7 }, (_, id): [number, string] => [id, `Board ${String(id)}`]);
  const single = (count: number) => [folder(1, 'Shop', [folder(2, 'Sales', [], boards.slice(0, count))])];
  expect(render(single(6))).not.toContain(t('tree.filter_projects'));
  expect(render(single(7))).toContain(t('tree.filter_projects'));
});

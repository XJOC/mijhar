import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';

import type { WorkspaceProject } from '../../api/types';
import { t } from '../../i18n';
import { DashboardsTree } from './DashboardsTree';

const SHOWN = { card_count: 2, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] };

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

function render(projects: WorkspaceProject[], dashboardId: number | null) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <DashboardsTree projects={projects} dashboardId={dashboardId} />
    </MemoryRouter>,
  );
}

const two = [
  project(1, [[10, 'Sales', [[100, 'Monthly']]], [11, 'Ops', [[110, 'Shipping']]]]),
  project(2, [[20, 'Stock', [[200, 'Moves']]]]),
];

it('opens only the branch of the open dashboard, and marks the dashboard once', () => {
  const html = render(two, 100);
  expect(html).toContain('Monthly');
  expect(html).not.toContain('Shipping');
  expect(html).not.toContain('Moves');
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
});

it('opens nothing without an open dashboard', () => {
  const html = render(two, null);
  expect(html).not.toContain('Sales');
  expect(html).toContain('Project 1');
});

it('draws the path to the open dashboard in the accent', () => {
  expect(render(two, 100)).toContain('after:bg-accent-text');
});

it('skips the project level with one project and puts its name over the folders', () => {
  const html = render([two[0] as WorkspaceProject], null);
  expect(html).toContain('<h2>Project 1</h2>');
  expect(html).toContain('Sales');
  expect(html).toContain('Ops');
});

it('shows the filter field only past eight projects', () => {
  const many = Array.from({ length: 9 }, (_, index) => project(index + 1, []));
  expect(render(many, null)).toContain(t('tree.filter_projects'));
  expect(render(many.slice(0, 8), null)).not.toContain(t('tree.filter_projects'));
});

it('says so when there are no projects', () => {
  expect(render([], null)).toContain(t('workspace.empty'));
});

it('leads to the map from the heading', () => {
  expect(render(two, null)).toContain('href="/dashboards"');
});

it('lists the starred dashboards first, under their own heading', () => {
  const starred = project(3, [[30, 'Docs', [[300, 'Starred one']]]]);
  const folder = starred.folders[0];
  const dashboard = folder?.dashboards[0];
  if (dashboard === undefined) {
    throw new Error('fixture');
  }
  dashboard.favorite = true;
  const html = render([...two, starred], null);
  expect(html).toContain('Starred one');
  expect(html.indexOf('Starred one')).toBeLessThan(html.indexOf('Project 1'));
});

it('draws no favorites heading when nothing is starred', () => {
  expect(render(two, null)).not.toContain(t('home.favorites'));
});

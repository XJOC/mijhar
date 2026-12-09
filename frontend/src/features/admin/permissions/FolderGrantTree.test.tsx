import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { WorkspaceFolder } from '../../../api/types';
import { t } from '../../../i18n';
import { FolderGrantTree } from './FolderGrantTree';

const folder = (id: number, name: string, folders: WorkspaceFolder[] = []): WorkspaceFolder => ({ id, name, path_only: false, folders, dashboards: [] });

// Shop holds Sales, which holds North; Ops is beside Sales.
const projects = [folder(1, 'Shop', [folder(10, 'Sales', [folder(12, 'North')]), folder(11, 'Ops')])];

function boxes(granted: number[]) {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <FolderGrantTree userId={4} projects={projects} granted={new Set(granted)} />
    </QueryClientProvider>,
  );
  const found = [...html.matchAll(/<input type="checkbox"([^>]*)\/>([^<]+)/g)];
  return Object.fromEntries(found.map(([, attributes = '', name = '']) => [name, `${attributes.includes('checked') ? 'on' : 'off'}${attributes.includes('disabled') ? ' fixed' : ''}`]));
}

test('a granted folder holds for what is under it, which shows checked and cannot change', () => {
  expect(boxes([10])).toEqual({ Shop: 'off', Sales: 'on', North: 'on fixed', Ops: 'off' });
  expect(boxes([1])).toEqual({ Shop: 'on', Sales: 'on fixed', North: 'on fixed', Ops: 'on fixed' });
});

test('with nothing granted every box is open to check', () => {
  expect(boxes([])).toEqual({ Shop: 'off', Sales: 'off', North: 'off', Ops: 'off' });
});

test('a folder under a grant says which one covers it', () => {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <FolderGrantTree userId={4} projects={projects} granted={new Set([10])} />
    </QueryClientProvider>,
  );
  expect(html).toContain(t('permissions.inside').replace('{name}', 'Sales'));
});

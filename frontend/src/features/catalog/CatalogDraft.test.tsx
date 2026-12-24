import { IsRestoringProvider, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, isValidElement, useContext, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { createMemoryRouter, Outlet, RouterProvider, useOutletContext } from 'react-router';
import { expect, onTestFinished, test, vi } from 'vitest';

import type { Me, WorkspaceTree } from '../../api/types';
import { BuildGuard } from '../admin/AdminGuard';
import { AuthGuard } from '../auth/AuthGuard';
import { ME_QUERY_KEY } from '../auth/useMe';
import type { EditorHeaderProps } from '../editor/EditorHeader';
import { NewQuestionPage } from '../editor/QuestionEditorPage';
import type { WidgetEditorProps } from '../editor/WidgetEditor';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { CatalogFolderContext } from './catalogFolder';
import { CatalogWorkspace } from './lazyRoute';

const start = '/questions/new?database=2&folder=5';
const catalog = '/catalog?project=2&folder=3';

let current: { title: string; setTitle: (title: string) => void; folder: number | null; pick: (id: number) => void } | null = null;

// Exercise the real question draft and its header callbacks without mounting browser controls.
vi.mock('../../components/AppLayout', () => ({ AppLayout: () => <Outlet /> }));
vi.mock('../editor/WidgetEditor', () => ({
  WidgetEditor: ({ header }: WidgetEditorProps) => header,
}));
vi.mock('../editor/EditorHeader', () => ({
  EditorHeader({ title, onTitle, beside }: EditorHeaderProps) {
    const folder = useContext(CatalogFolderContext);
    useLayoutEffect(() => {
      if (!isValidElement<{ onChange: (id: number) => void }>(beside)) throw new Error('Missing folder picker');
      current = { title, setTitle: onTitle, folder, pick: beside.props.onChange };
      return () => { current = null; };
    }, [title, onTitle, beside, folder]);
    return null;
  },
}));

function clientForDraft() {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(ME_QUERY_KEY, { id: 4, name: '', email: '', role: 'viewer', access_revision: 'one' } satisfies Me);
  client.setQueryData(WORKSPACE_TREE_KEY, {
    databases: [1, 2].map(id => ({ id, name: String(id), kind: 'mysql', is_active: true, field_scope: 'all' })),
    projects: [3, 5].map(id => ({ id, name: String(id), path_only: false, can_build: true, folders: [], dashboards: [] })),
  } satisfies WorkspaceTree);
  return client;
}

async function visit() {
  const client = clientForDraft();
  let canReturn = false;
  function Catalog() {
    const available = useOutletContext<boolean>();
    useLayoutEffect(() => { canReturn = available; }, [available]);
    return null;
  }

  const workspace = {
    element: <CatalogWorkspace />,
    children: [
      { path: '/questions/new', element: <IsRestoringProvider value><NewQuestionPage /></IsRestoringProvider> },
      { path: '/catalog', element: <Catalog /> },
    ],
  };
  const router = createMemoryRouter([
    { element: <AuthGuard />, children: [{ element: <BuildGuard />, children: [workspace] }] },
    { path: '/folders/3', element: null },
  ], { initialEntries: [start] });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('window', Object.assign(new EventTarget(), { HTMLIFrameElement: EventTarget }));
  vi.stubGlobal('document', new EventTarget());
  vi.stubGlobal('fetch', vi.fn());
  vi.useFakeTimers();
  const host = Object.assign(new EventTarget(), { nodeType: 1, tagName: 'DIV', ownerDocument: new EventTarget() });
  const root = createRoot(host as unknown as HTMLElement);
  onTestFinished(() => {
    act(() => root.unmount());
    router.dispose();
    client.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
  });
  return {
    draft: () => current,
    location: () => router.state.location,
    canReturn: () => canReturn,
    revise: (change: Partial<Me>) => act(async () => {
      client.setQueryData<Me>(ME_QUERY_KEY, me => me && { ...me, ...change });
      await vi.advanceTimersByTimeAsync(5);
    }),
    open: (to: string, state?: string) => act(async () => { await router.navigate(to, { state }); }),
    back: (steps: number) => act(async () => { await router.navigate(-steps); }),
  };
}

test('an unrelated catalog visit does not keep a draft', async () => {
  const page = await visit();
  act(() => page.draft()?.setTitle('Unrelated'));
  expect(page.draft()?.title).toBe('Unrelated');
  await page.open(catalog, 'unrelated');
  expect(page.canReturn()).toBe(false);
  await page.back(1);
  expect(page.draft()?.title).toBe('');
});

test('a linked visit cannot carry the draft into a later visit without an origin', async () => {
  const page = await visit();
  act(() => page.draft()?.setTitle('First visit'));
  act(() => page.draft()?.pick(3));
  await page.open(catalog, page.location().key);
  expect(page.canReturn()).toBe(true);
  await page.back(1);
  expect(page.draft()).toMatchObject({ title: 'First visit', folder: 3 });

  await page.open(catalog);
  expect(page.canReturn()).toBe(false);
  await page.back(1);
  expect(page.draft()).toMatchObject({ title: '', folder: 5 });
});

test('visiting a catalog model pauses the editor and Back restores the same draft', async () => {
  const page = await visit();
  const opening = page.location();
  expect(page.draft()?.folder).toBe(5);
  act(() => page.draft()?.setTitle('Unsaved'));
  act(() => page.draft()?.pick(3));
  expect(page.location()).toBe(opening);
  expect(page.draft()).toMatchObject({ title: 'Unsaved', folder: 3 });
  await page.open(catalog, page.location().key);
  expect(page.canReturn()).toBe(true);
  expect(page.draft()).toBeNull();
  expect(JSON.stringify(page.location())).not.toContain('Unsaved');
  await page.open(catalog + '&model=7');
  expect(page.canReturn()).toBe(false);
  await page.back(2);
  expect(page.draft()).toMatchObject({ title: 'Unsaved', folder: 3 });
});

test.each([{ id: 5 }, { access_revision: 'two' }])('a change to %j drops the paused editor', async change => {
  const page = await visit();
  act(() => page.draft()?.setTitle('Private'));
  await page.open(catalog, page.location().key);
  expect(page.canReturn()).toBe(true);
  await page.revise(change);
  expect(page.canReturn()).toBe(false);
  await page.back(1);
  expect(page.draft()?.title).toBe('');
  expect(fetch).not.toHaveBeenCalled();
});

test('a fresh question and leaving the authoring routes each release the old draft', async () => {
  const page = await visit();
  act(() => page.draft()?.setTitle('First draft'));
  await page.open(catalog, page.location().key);
  await page.open(start);
  expect(page.draft()?.title).toBe('');
  act(() => page.draft()?.setTitle('Second draft'));
  await page.open(catalog, page.location().key);
  await page.open('/folders/3');
  await page.back(2);
  expect(page.draft()?.title).toBe('');
});

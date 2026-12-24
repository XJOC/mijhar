import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, onTestFinished, vi } from 'vitest';

import { publicLinksKey } from '../../api/publicLinks';
import type { DashboardFilter, DashboardView, Me, QueryResult, RunRequest } from '../../api/types';
import { t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { SETTINGS_KEY } from './useBoardLayout';
import sample from './linkedSample.json';
import { dashboardQueryKey } from './useDashboard';

// Arabic names as a reader sees them. Two places share one name on purpose.
const { names, options } = sample;

export type Scenario = { defaults?: boolean; independent?: boolean; chart?: boolean; draft?: boolean; conflicts?: number };

function board({ defaults, independent, chart, draft }: Scenario): DashboardView {
  const field: DashboardFilter = {
    name: 'region', label: names.region, kind: 'text', multiple: false, allowed_values: [], values_query: { project_id: 3 },
  };
  const city: DashboardFilter = { ...field, name: 'city', label: names.city, ...(!independent && { depends_on: 'region' }) };
  const filters = defaults ? [{ ...field, default_values: ['east'] }, { ...city, default_values: ['khobar'] }] : [field, city];
  if (draft) filters.push({ name: 'kind', label: 'Kind', kind: 'text', multiple: true, allowed_values: ['sample'] });
  return {
    id: 42, folder_id: 1, title: 'Branches', description: '', can_build: true, filters_locked: false, lock: null, delete_lock: null,
    filters,
    tabs: [{ id: 6, name: 'Other', position: 0 }, { id: 7, name: 'Orders', position: 1 }],
    widgets: [{
      id: 9, dashboard_id: 42, tab_id: 7, title: 'Total orders', project_id: 3, chart_type: chart ? 'hbar' : 'kpi',
      visual_config: { x: chart ? 'region' : null, y: ['orders'], money: [] }, position: 0, width: 6, height: 1, col: null, row: null, body: null,
    }],
  };
}

function clientFor(dashboard: DashboardView) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 240_000, refetchOnWindowFocus: false } } });
  client.setQueryData(ME_QUERY_KEY, { id: 1, name: '', email: 'test@example.test', role: 'admin', access_revision: 'A' } satisfies Me);
  client.setQueryData(SETTINGS_KEY, { board_layout: 'seamed' });
  client.setQueryData(WORKSPACE_TREE_KEY, { projects: [], databases: [] });
  client.setQueryData(publicLinksKey(42), []);
  client.setQueryData(dashboardQueryKey(42), dashboard);
  return client;
}

const east = 'region=east&city=khobar';
const west = 'region=west&city=khobar';
const repeated = 'region=&region=west&region=east&city=shared&city=shared&city=wharf';
const cleared = 'region=&city=';
const eastOnly = 'region=east&city=';
const westOnly = 'region=west&city=';
const north = 'region=north&city=shared';

export const links = { east, west, repeated, cleared, eastOnly, north };
export const entries = {
  noParent: [
    ['L01', false, '', ''],
    ['L04', false, 'city=khobar', ''],
    ['L07', true, cleared, cleared],
    ['L14', true, 'region=', cleared],
  ] as const,
  withCity: [
    ['L02', false, east, 'east', 'khobar', 13, east],
    ['L05', true, '', 'east', 'khobar', 13, east],
    ['L06', true, 'region=west', 'west', undefined, 41, westOnly],
    ['L09', false, repeated, 'west', 'shared', 7, 'region=west&city=shared'],
    ['L10', false, north, 'north', undefined, 0, 'region=north'],
    ['L12', false, 'region=west&city=wharf', 'west', 'wharf', 11, 'region=west&city=wharf'],
    ['L13', false, 'region=west&city=share', 'west', undefined, 41, 'region=west'],
  ] as const,
  clearedCity: [
    ['L11', 'city=', 'east', 18, eastOnly],
    ['L06 reopened', westOnly, 'west', 41, westOnly],
  ] as const,
};

export type Region = Exclude<keyof typeof options, 'region'>;

export function list(name: keyof typeof options, truncated = false) {
  const rows = truncated ? options[name].slice(0, 1) : options[name];
  const body: QueryResult = { columns: ['id', 'name'], rows, truncated };
  return Response.json(body, { headers: truncated ? {} : { 'x-mijhar-ttl-ms': '60000' } });
}

const branches = [
  ['east', 'khobar', 11], ['east', 'khobar', 2], ['east', 'shared', 5],
  ['west', 'jeddah', 23], ['west', 'shared', 7], ['west', 'wharf', 11], ['north', null, 0],
] as const;

function orders({ filters }: RunRequest) {
  const [region] = filters.region ?? [];
  const [city] = filters.city ?? [];
  return branches.reduce((sum, [r, c, count]) =>
    (region === undefined || region === r) && (city === undefined || city === c) ? sum + count : sum, 0);
}

async function settle() {
  // React Query batches notifications on the next timer after each committed render.
  await act(async () => { await vi.advanceTimersByTimeAsync(5); });
  await act(async () => { await vi.advanceTimersByTimeAsync(5); });
}

function intercept({ chart, conflicts = 0 }: Scenario) {
  const requests: (string | RunRequest)[] = [];
  const waiting = new Map<number, (response: Response) => void>();
  let next = 0;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    if (init.method === 'POST' && url === '/api/v1/widgets/9/run' && typeof init.body === 'string') {
      const request = JSON.parse(init.body) as RunRequest;
      requests.push(request);
      if (conflicts > 0) {
        conflicts--;
        return Response.json({ code: 'conflict' }, { status: 409 });
      }
      const total = orders(request);
      // The chart adds a west drill target alongside the measure, even on the initial east view.
      const result: QueryResult = chart
        ? { columns: ['region', 'orders'], rows: [['west', total]], truncated: false }
        : { columns: ['orders'], rows: [[total]], truncated: false };
      return Response.json(result);
    }
    requests.push((init.method ?? 'GET') === 'GET' ? url : `${init.method} ${url}`);
    // Keep aborted requests releasable. A stale success or failure can still arrive.
    return new Promise<Response>(resolve => waiting.set(next++, resolve));
  });
  return {
    requests,
    async reply(index: number, response: Response) {
      const release = waiting.get(index);
      if (!release) throw new Error(`Missing list request ${String(index)}: ${JSON.stringify(requests)}`);
      waiting.delete(index);
      release(response);
      await settle();
      // Cross React Query's normal retry delays without expiring the parent.
      if (!response.ok) await act(async () => { await vi.advanceTimersByTimeAsync(8_000); });
      if (chart) await act(async () => { await vi.dynamicImportSettled(); });
    },
  };
}

type Handler = (event: { target: ElementStub; type: string; preventDefault: () => void }) => void;

// As in the assistant delivery fixture, let React DOM run its own effects and refs on in-memory nodes.
class ElementStub {
  nodeType = 1;
  ownerDocument = document;
  parentNode?: ElementStub;
  children: ElementStub[] = [];
  nodeValue = '';
  nodeName: string;
  tagName: string;
  attributes = new Map<string, string>();
  style = { setProperty() {} };
  clientHeight = 200;
  type = '';
  checked = false;
  handlers = { click: [] as Handler[], submit: [] as Handler[] };

  constructor(tag: string) {
    this.tagName = this.nodeName = tag.toUpperCase();
  }
  get textContent(): string {
    return this.nodeValue + this.children.map(child => child.textContent).join('');
  }
  set textContent(text: string) {
    this.children = [];
    this.nodeValue = text;
  }
  appendChild(child: ElementStub) {
    child.parentNode?.removeChild(child);
    this.children.push(child);
    child.parentNode = this;
  }
  insertBefore(child: ElementStub, next: ElementStub) {
    child.parentNode?.removeChild(child);
    this.children.splice(this.children.indexOf(next), 0, child);
    child.parentNode = this;
  }
  removeChild(child: ElementStub) {
    this.children.splice(this.children.indexOf(child), 1);
    child.parentNode = undefined;
  }
  setAttribute(key: string, value: string) { this.attributes.set(key, String(value)); }
  removeAttribute(key: string) { this.attributes.delete(key); }
  find(match: (node: ElementStub) => boolean): ElementStub[] {
    return this.children.flatMap(child => match(child) ? [child] : child.find(match));
  }
  role(name: string) {
    return this.find(node => node.attributes.get('role') === name);
  }
  get disabled() {
    return this.attributes.has('disabled') || this.attributes.get('aria-disabled') === 'true';
  }
  getBoundingClientRect() { return { left: 0, top: 0, bottom: 32, width: 120, height: 32 }; }
  querySelectorAll(selector: string) {
    return selector === '[data-row]' ? this.find(node => node.attributes.has('data-row')) : [];
  }
  // The board's bar finds the page's title through what holds them both.
  get parentElement(): ElementStub | null { return this.parentNode ?? null; }
  querySelector(selector: string) {
    return selector === 'h1' ? this.find(node => node.tagName === 'H1')[0] ?? null : null;
  }
  closest() { return null; }
  scrollIntoView() {}
  hidePopover() {}
  focus() {}
  addEventListener(type: string, handler: Handler) {
    if (type === 'click' || type === 'submit') this.handlers[type].push(handler);
  }
  removeEventListener() {}
}

function container() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('HTMLElement', ElementStub);
  vi.stubGlobal('HTMLCanvasElement', class extends ElementStub {});
  vi.stubGlobal('window', Object.assign(new EventTarget(), {
    location: new URL('https://example.test'), HTMLIFrameElement: class extends EventTarget {},
    setTimeout, clearTimeout,
    matchMedia: () => Object.assign(new EventTarget(), { matches: false }),
  }));
  vi.stubGlobal('document', Object.assign(new EventTarget(), {
    createElement: (tag: string) => new ElementStub(tag),
    createElementNS: (_: string, tag: string) => new ElementStub(tag),
    createTextNode: (nodeValue: string) => Object.assign(new ElementStub('#text'), { nodeValue, nodeType: 3 }),
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { dataset: {} },
  }));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  return new ElementStub('div');
}

function controls(host: ElementStub) {
  const buttons = () => host.find(node => node.tagName === 'BUTTON');
  const button = (label: string) => buttons().find(node =>
    node.textContent.startsWith(label) || node.attributes.get('aria-label') === label || node.attributes.get('title') === label);
  const card = () => host.find(node => node.attributes.get('data-card') === '9')[0];

  async function activate(target: ElementStub | undefined, label: string) {
    if (!target || target.disabled) throw new Error(`Missing or disabled control "${label}" in ${host.textContent}`);
    await act(async () => {
      if (target.type === 'checkbox') target.checked = !target.checked;
      const type = target.tagName === 'FORM' ? 'submit' : 'click';
      for (const handler of host.handlers[type]) handler({ type, target, preventDefault() {} });
    });
    await act(async () => { await vi.dynamicImportSettled(); });
    await settle();
  }

  return {
    button, card,
    async startDraft() {
      await activate(button('Kind'), 'Kind');
      await activate(host.find(node => node.type === 'checkbox')[0], 'sample');
      await activate(button('Kind'), 'Kind');
    },
    async submit() {
      const apply = button(t('filters.apply'));
      if (!apply || apply.disabled || apply.attributes.has('hidden')) throw new Error('No active Apply button');
      await activate(host.find(node => node.tagName === 'FORM')[0], 'Apply');
    },
    press: (label: string) => activate(button(label), label),
    mark: (value: string) => activate(buttons().find(node => node.attributes.get('data-value') === value), value),
    async choose(field: string, label: string) {
      await activate(button(field), field);
      const options = host.role('dialog')[0]?.role('listbox')[0]?.role('option');
      await activate(options?.find(node => node.textContent === label), label);
    },
    shows(total: number) {
      return Boolean(card()?.find(node => node.tagName === 'SPAN' && node.textContent === String(total)).length);
    },
  };
}

const extra = 'tab=7&card=9&source=demo';

function params(search: string) {
  return [...new URLSearchParams(search)].sort();
}

export async function mount(input: string, scenario: Scenario, content: (dashboard: DashboardView) => ReactNode) {
  vi.useFakeTimers({ now: new Date('2026-12-20T10:00:00Z') });
  const dashboard = board(scenario);
  const client = clientFor(dashboard);
  const http = intercept(scenario);
  const initial = [input, extra].filter(Boolean).join('&');
  const router = createMemoryRouter([{ path: '/dashboards/:id', element: content(dashboard) }], {
    initialEntries: [`/dashboards/42?${initial}`],
  });
  const history: string[] = [];
  let key = router.state.location.key;
  router.subscribe(({ location, historyAction }) => {
    if (location.key !== key) history.push(historyAction);
    key = location.key;
  });
  const host = container();
  const root = createRoot(host as unknown as HTMLElement);
  onTestFinished(() => {
    act(() => root.unmount());
    router.dispose();
    client.clear();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  await act(async () => {
    root.render(createElement(QueryClientProvider, { client }, createElement(RouterProvider, { router })));
  });
  await settle();
  return {
    ...http, ...controls(host), host, history,
    async revise(change: 'access' | 'definition') {
      if (change === 'access') {
        client.setQueryData<Me>(ME_QUERY_KEY, me => me && { ...me, access_revision: 'C' });
      } else {
        // A viewer may receive the same fields after a source change. The read timestamp is new.
        client.setQueryData(dashboardQueryKey(42), dashboard);
      }
      await settle();
    },
    async go(delta: number) {
      await act(async () => { await router.navigate(delta); });
      await settle();
    },
    search: () => new URLSearchParams(router.state.location.search),
    address(output = input) {
      expect(params(router.state.location.search)).toEqual(params([output, extra].filter(Boolean).join('&')));
    },
  };
}

export function stopped(page: Awaited<ReturnType<typeof mount>>) {
  expect(page.card()?.textContent).toBeUndefined();
  for (const label of [t('tabs.refresh'), t('board.share'), t('export.open'), t('dashboard.copy_link')]) {
    expect(page.button(label)?.disabled, label).not.toBe(false);
  }
  expect(page.host.textContent).not.toMatch(/khobar|share|wharf|gone|jeddah|east|west|north|query_timeout/);
}

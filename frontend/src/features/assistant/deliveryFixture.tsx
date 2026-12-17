import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, onTestFinished, vi } from 'vitest';

import { t } from '../../i18n';
import { Assistant } from './Assistant';
import { AssistantPage } from './AssistantPage';
import * as api from './api';

export const token = 'generated-first-token';
export const available: api.Options = {
  revision: 'policy', fields: [{ label: 'Sales', operation: 'sum' }],
  linked: false, expired: false, grant: null,
};

export function current(generation: string, seconds = 60): api.Options {
  return {
    ...available, linked: true,
    grant: { generation, remaining_seconds: seconds, fields: [0], catalog_used: false },
  };
}

// Node has no DOM. Keep React's own refs, effects and delegated event handlers.
class ElementStub {
  nodeType = 1;
  ownerDocument = document;
  children: ElementStub[] = [];
  parentNode?: ElementStub;
  textContent = '';
  value = '';
  checked = false;
  type = '';
  options = [];
  style = {};
  attributes = new Map<string, string>();
  clicks: ((event: { target: ElementStub; type: string }) => void)[] = [];
  nodeName: string;
  tagName: string;

  constructor(tag: string) {
    this.nodeName = this.tagName = tag.toUpperCase();
  }
  appendChild(child: ElementStub) {
    this.children.push(child);
    child.parentNode = this;
  }
  insertBefore(child: ElementStub, next: ElementStub) {
    this.children.splice(this.children.indexOf(next), 0, child);
    child.parentNode = this;
  }
  removeChild(child: ElementStub) {
    this.children.splice(this.children.indexOf(child), 1);
    child.parentNode = undefined;
  }
  setAttribute(key: string, value: string) { this.attributes.set(key, value); }
  removeAttribute(key: string) { this.attributes.delete(key); }
  addEventListener(type: string, listener: ElementStub['clicks'][number]) {
    if (type === 'click') this.clicks.push(listener);
  }
  showModal() {}
  close() {}
  focus() {}
  select() {}
  find(tag: string): ElementStub[] {
    return this.children.flatMap(child => child.tagName === tag ? [child] : child.find(tag));
  }
}

function container() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('window', Object.assign(new EventTarget(), {
    location: new URL('https://example.test'), HTMLIFrameElement: class extends EventTarget {},
  }));
  vi.stubGlobal('document', Object.assign(new EventTarget(), {
    createElement: (tag: string) => new ElementStub(tag),
    createElementNS: (_: string, tag: string) => new ElementStub(tag),
    createTextNode: (textContent: string) => Object.assign(new ElementStub('#text'), { textContent, nodeType: 3 }),
  }));
  return new ElementStub('div');
}

export async function settle(ms = 5) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
}

function controls(host: ElementStub) {
  const button = (label: string) => host.find('BUTTON').find(b => b.textContent === label);
  const has = (label: string) => host.find('BUTTON').some(b => b.textContent === label)
    || host.find('P').some(p => p.textContent === label);
  async function press(target?: ElementStub) {
    if (!target || target.attributes.has('disabled')) throw new Error('Missing or disabled control');
    await act(async () => {
      if (target.type === 'checkbox') target.checked = !target.checked;
      for (const listener of host.clicks) listener({ target, type: 'click' });
    });
  }
  return {
    has,
    async begin() {
      const boxes = host.find('INPUT').filter(input => input.type === 'checkbox');
      expect(boxes).toHaveLength(2);
      for (const box of boxes) await press(box);
      await press(button(t('assistant.issue')));
      expect(api.issue).toHaveBeenCalledExactlyOnceWith('policy', [0]);
    },
    async tryReveal() {
      const show = button(t('assistant.show'));
      if (show && !show.attributes.has('disabled')) await press(show);
      await settle();
      return host.find('TEXTAREA').some(area => area.value.includes(token));
    },
    async reveal() {
      await press(button(t('assistant.show')));
      await settle();
      const area = host.find('TEXTAREA')[0];
      if (!area) throw new Error('Missing file');
      return area;
    },
    assertClosed() {
      expect(has(t('assistant.show'))).toBe(false);
      expect(host.find('TEXTAREA')).toHaveLength(0);
    },
  };
}

export async function mountLink(entry: 'page' | 'dialog') {
  vi.useFakeTimers();
  const host = container();
  const root = createRoot(host as unknown as HTMLElement);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const status = vi.spyOn(api, 'options').mockResolvedValue(available);
  let release: () => void = () => { throw new Error('Issue has not started'); };
  vi.spyOn(api, 'issue').mockImplementation(() => new Promise(resolve => {
    release = () => resolve({ token, generation: 'first' });
  }));
  onTestFinished(() => {
    act(() => root.unmount());
    client.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  await act(async () => {
    root.render(<QueryClientProvider client={client}>
      {entry === 'page' ? <AssistantPage /> : <Assistant back={vi.fn()} close={vi.fn()} />}
    </QueryClientProvider>);
  });
  await settle();
  return {
    ...controls(host),
    async finish(next: api.Options | null) {
      const calls = status.mock.calls.length;
      status.mockResolvedValue(next);
      release();
      await settle();
      expect(status).toHaveBeenCalledTimes(calls + 1);
      expect(client.isMutating()).toBe(0);
    },
    async refresh(next: api.Options | null) {
      status.mockResolvedValue(next);
      await client.refetchQueries({ queryKey: ['assistant-link'] });
      await settle();
    },
    pendingRefresh(next: api.Options | null) {
      let complete: () => void = () => { throw new Error('Missing refresh'); };
      status.mockImplementationOnce(() => new Promise(resolve => {
        complete = () => { resolve(next); };
      }));
      void client.refetchQueries({ queryKey: ['assistant-link'] });
      return complete;
    },
  };
}

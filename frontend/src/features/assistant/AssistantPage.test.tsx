import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';

import { t } from '../../i18n';
import { AssistantPage } from './AssistantPage';
import type { Grant, Options } from './api';

const available: Options = {
  fields: [{ label: 'Sales', operation: 'sum' }], revision: 'policy', linked: false, expired: false, grant: null,
};
const active: Grant = { remaining_seconds: 1799, catalog_used: true, fields: [0], generation: 'generation-id' };

function render(status?: Options | null) {
  const client = new QueryClient();
  if (status !== undefined) client.setQueryData(['assistant-link'], status);
  const html = renderToStaticMarkup(<QueryClientProvider client={client}><AssistantPage /></QueryClientProvider>);
  client.clear();
  return html;
}

it('waits for the role policy and offers a retry when sharing is disabled', () => {
  expect(render()).toContain('aria-busy="true"');
  const disabled = render(null);
  expect(disabled).toContain(t('assistant.closed'));
  expect(disabled).toContain(t('action.retry'));
  expect(disabled).not.toContain(t('assistant.issue'));
});

it('separates client setup from permission and requires fresh approval', () => {
  const html = render(available);
  for (const key of ['link', 'inactive', 'codex', 'local_json', 'node', 'server', 'file', 'allow'] as const) {
    expect(html).toContain(t(`assistant.${key}`));
  }
  expect(html).toMatch(/<button[^>]*disabled/);
  expect(html).not.toContain(t('assistant.paste'));
  expect(html).not.toContain(t('assistant.show'));
  expect(html).not.toContain('MIJHAR_MCP_CONFIG');
});

it('shows evidence of use and remaining time after reload without a reveal action', () => {
  const html = render({ ...available, linked: true, grant: active });
  expect(html).toContain(t('assistant.active'));
  expect(html).toContain('29:59');
  expect(html).toContain(t('assistant.used'));
  expect(html).toContain(t('assistant.revoke'));
  expect(html).not.toContain(t('assistant.waiting'));
  expect(html).not.toContain(t('assistant.show'));
  expect(html).not.toContain(active.generation);
});

it('distinguishes an expired permission from a fresh session even on initial load', () => {
  const html = render({ ...available, expired: true });
  expect(html).toContain(t('assistant.expired'));
  expect(html).not.toContain(t('assistant.inactive'));
  expect(html).not.toContain(t('assistant.revoke'));
  expect(html).not.toContain(t('assistant.show'));
});

it.each([false, true])('keeps paths inside a closed first-time setup disclosure (expired %s)', expired => {
  const html = render({ ...available, expired });
  const setup = html.match(/<details(?: class="[^"]*")?><summary[^>]*>.*?<\/details>/s)?.[0];
  expect(setup).toContain(t('assistant.first_setup'));
  expect(setup).toContain(t('assistant.setup'));
  expect(setup).toContain(t('assistant.node'));
  expect(setup).toContain(t('assistant.server'));
  expect(setup).toContain(t('assistant.file'));
  expect(setup).not.toContain(t('assistant.scope'));
  expect(html).toContain('Sales');
  expect(html).toContain(t('assistant.issue'));
});

it('prioritizes review over replacing an active grant', () => {
  const html = render({ ...available, linked: true, grant: active });
  expect(html).toMatch(/<details[^>]*><summary[^>]*>[^<]+<\/summary><fieldset/);
  expect(html.indexOf(t('assistant.paste'))).toBeLessThan(html.indexOf(t('assistant.issue')));
  expect(html).toContain(t('assistant.linked'));
});

it('offers a result focus target outside the tab order after retry', () => {
  for (const status of [available, { ...available, linked: true, grant: active }]) {
    const html = render(status);
    expect(html).toMatch(/<p(?=[^>]*role="status")(?=[^>]*tabindex="-1")/i);
    expect(html).not.toMatch(/autofocus/i);
  }
});

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToString } from 'react-dom/server';
import { expect, test } from 'vitest';

import { SETTINGS_KEY, useBoardLayout } from './useBoardLayout';

function Layout() {
  return <span>{useBoardLayout()}</span>;
}

function render(client: QueryClient): string {
  return renderToString(
    <QueryClientProvider client={client}>
      <Layout />
    </QueryClientProvider>,
  );
}

test('the cards are joined until the settings say otherwise', () => {
  const client = new QueryClient();
  expect(render(client)).toBe('<span>seamed</span>');

  client.setQueryData(SETTINGS_KEY, { board_layout: 'spaced' });
  expect(render(client)).toBe('<span>spaced</span>');
});

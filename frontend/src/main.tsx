import './startup';

import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { queryClient } from './api/queryClient';
import { App } from './App';
import { isDefaultName } from './features/identity/brand';
import { t } from './i18n';
import './styles/tokens.css';

// The server writes the organization's name into the page; only Mijhar's own is translated here.
if (isDefaultName(document.title)) {
  document.title = t('app.name');
}

const container = document.getElementById('root');
if (container === null) {
  throw new Error('index.html has no #root element');
}

createRoot(container).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);

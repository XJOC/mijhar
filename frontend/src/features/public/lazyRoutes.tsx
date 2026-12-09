import { lazy, Suspense } from 'react';

import { t } from '../../i18n';

// The public page is its own chunk: a visitor never downloads the admin screens or the editor, and no one else downloads this.
const PublicPage = lazy(() => import('./PublicPage').then((module) => ({ default: module.PublicPage })));

export function LazyPublicPage() {
  // Nothing of the page is drawn until its chunk is in, so the fallback is only the ground, with a name for screen readers.
  return (
    <Suspense fallback={<div role="status" aria-busy="true" aria-label={t('state.loading')} className="min-h-dvh bg-bg" />}>
      <PublicPage />
    </Suspense>
  );
}

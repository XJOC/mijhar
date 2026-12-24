import { Activity, lazy, Suspense, useContext, useState } from 'react';
import { Outlet, UNSAFE_LocationContext, useMatch, useOutlet } from 'react-router';

import { Skeleton } from '../../components/Skeleton';

const CatalogPage = lazy(() => import('./CatalogPage').then((module) => ({ default: module.CatalogPage })));

// The editor derives its initial database and table from its own URL. Keep that URL
// with one paused editor while browsing the catalog, inside the session and build guards.
export function CatalogWorkspace() {
  const editing = useMatch('/questions/new') !== null;
  const context = useContext(UNSAFE_LocationContext);
  const outlet = useOutlet();
  const [draft, setDraft] = useState(editing ? { context, outlet, paused: false } : null);
  const fromEditor = draft !== null && context.location.state === draft.context.location.key;
  if (editing && (draft?.context.location.key !== context.location.key || draft.paused)) {
    setDraft({ context, outlet, paused: false });
  } else if (!editing && draft && !draft.paused) {
    setDraft(fromEditor ? { ...draft, paused: true } : null);
  }

  return (
    <>
      {draft && (
        <Activity key={draft.context.location.key} mode={editing ? 'visible' : 'hidden'}>
          <UNSAFE_LocationContext value={draft.context}>{draft.outlet}</UNSAFE_LocationContext>
        </Activity>
      )}
      {!editing && <Outlet context={fromEditor} />}
    </>
  );
}

export function LazyCatalogPage() {
  return (
    <Suspense fallback={<Skeleton lines={6} />}>
      <CatalogPage />
    </Suspense>
  );
}

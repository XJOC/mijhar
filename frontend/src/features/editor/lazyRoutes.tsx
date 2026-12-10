import { lazy, Suspense, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import { Skeleton } from '../../components/Skeleton';

// The editor screens load on demand, so a viewer never downloads them
// (or CodeMirror with them). This file is the only part in the main bundle.
const DashboardEditorPage = lazy(() =>
  import('./DashboardEditorPage').then((module) => ({ default: module.DashboardEditorPage })),
);
const NewWidgetPage = lazy(() => import('./WidgetEditorPage').then((module) => ({ default: module.NewWidgetPage })));
// Which editor a card opens in depends on the card, so the choice is made inside this chunk.
const EditCardPage = lazy(() => import('./EditCardPage').then((module) => ({ default: module.EditCardPage })));
const NewFromTablePage = lazy(() => import('./NewCardFromTablePage').then((module) => ({ default: module.NewCardFromTablePage })));
const NewTextPage = lazy(() => import('./TextEditorPage').then((module) => ({ default: module.NewTextPage })));
const NewQuestionPage = lazy(() => import('./QuestionEditorPage').then((module) => ({ default: module.NewQuestionPage })));
const EditQuestionPage = lazy(() => import('./QuestionEditorPage').then((module) => ({ default: module.EditQuestionPage })));

function Loading({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Skeleton lines={8} />}>{children}</Suspense>;
}

export function LazyDashboardEditorPage() {
  return (
    <Loading>
      <DashboardEditorPage />
    </Loading>
  );
}

/** The new-card route opens the text editor for `?kind=text` or `?kind=heading`, and the card editor otherwise. */
export function LazyNewWidgetPage() {
  const kind = useSearchParams()[0].get('kind');
  return <Loading>{kind === 'text' || kind === 'heading' ? <NewTextPage /> : <NewWidgetPage />}</Loading>;
}

export function LazyEditWidgetPage() {
  return (
    <Loading>
      <EditCardPage />
    </Loading>
  );
}

/** `/questions/new` and `/questions/:id/edit`: a saved question in the card editor. */
export function LazyNewQuestionPage() {
  return (
    <Loading>
      <NewQuestionPage />
    </Loading>
  );
}

export function LazyEditQuestionPage() {
  return (
    <Loading>
      <EditQuestionPage />
    </Loading>
  );
}

/** `/editor/new?project=&table=`: a new card in the question builder, opened from the table explorer. */
export function LazyNewFromTablePage() {
  return (
    <Loading>
      <NewFromTablePage />
    </Loading>
  );
}

// The dialogs of the board and of the dashboard editor load when asked for. This file is the only part of them
// that a board downloads on opening.

import { lazy, Suspense, type ReactNode } from 'react';

import { ChunkFailed } from '../../components/ChunkFailed';
import { ErrorBoundary } from '../dashboards/ErrorBoundary';
import type { AddQuestionProps } from './AddQuestionDialog';
import type { SaveAsQuestionProps } from './SaveAsQuestionDialog';

const SaveAsQuestionDialog = lazy(() => import('./SaveAsQuestionDialog').then((module) => ({ default: module.SaveAsQuestionDialog })));
const AddQuestionDialog = lazy(() => import('./AddQuestionDialog').then((module) => ({ default: module.AddQuestionDialog })));

function Chunk({ onFail, children }: { onFail: () => void; children: ReactNode }) {
  return (
    <ErrorBoundary fallback={() => <ChunkFailed message="create.load_failed" onClose={onFail} />}>
      <Suspense fallback={null}>{children}</Suspense>
    </ErrorBoundary>
  );
}

export function LazySaveAsQuestion(props: SaveAsQuestionProps) {
  return (
    <Chunk onFail={props.onClose}>
      <SaveAsQuestionDialog {...props} />
    </Chunk>
  );
}

export function LazyAddQuestion(props: AddQuestionProps) {
  return (
    <Chunk onFail={() => props.onClose(null)}>
      <AddQuestionDialog {...props} />
    </Chunk>
  );
}

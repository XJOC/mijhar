import { useEffect, useEffectEvent, useState } from 'react';

import { ApiError } from '../../../api/client';
import { confirmFields, previewFields, type Draft, type Preview } from './api';

type Page = { impact: Preview['impact']; offset: number };
export type Review =
  | { status: 'loading' | 'saving' }
  | { status: 'failed'; conflict: boolean; retry: () => Promise<void> }
  | (Page & { status: 'more'; next: () => Promise<void> })
  | (Page & { status: 'ready'; save: (losses: boolean, schema: boolean) => Promise<void> });

const lifetime = 10 * 60_000;

function valid(page: Preview, offset: number, total?: number) {
  const { impact, next, review } = page;
  const end = offset + impact.items.length;
  if (total !== undefined && total !== impact.total) return false;
  if (impact.items.length > 100 || impact.total > 65_536 || end > impact.total) return false;
  if (end < impact.total) return impact.items.length > 0 && !!next && !review;
  return !next && !!review;
}

// Only the currently displayed action can consume its single-use server token.
export function startReview(id: number, draft: Draft, publish: (state: Review) => void, saved: () => void) {
  let generation = 0;
  let expires = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function fail(error?: unknown) {
    clearTimeout(timer);
    const attempt = ++generation;
    const conflict = !error || (error instanceof ApiError && error.status === 409);
    publish({ status: 'failed', conflict, retry: () => load(attempt) });
  }

  async function save(attempt: number, token: string, losses: boolean, schema: boolean) {
    if (attempt !== generation || !losses || !schema) return;
    if (Date.now() >= expires) return fail();
    clearTimeout(timer);
    const request = ++generation;
    publish({ status: 'saving' });
    try {
      await confirmFields(id, draft, token);
    } catch (error) {
      if (request === generation) fail(error);
      return;
    }
    if (request === generation) saved();
  }

  async function load(attempt: number, offset = 0, total?: number, cursor?: string) {
    if (attempt !== generation) return;
    if (!cursor) {
      expires = Date.now() + lifetime;
      timer = setTimeout(fail, lifetime);
    }
    if (Date.now() >= expires) return fail();
    const request = ++generation;
    publish({ status: 'loading' });
    try {
      const page = await previewFields(id, draft, cursor);
      if (request !== generation) return;
      if (Date.now() >= expires || !valid(page, offset, total)) return fail();
      const { impact, next, review } = page;
      if (next) {
        const advance = () => load(request, offset + impact.items.length, impact.total, next);
        publish({ status: 'more', offset, impact, next: advance });
      } else if (review) {
        publish({ status: 'ready', offset, impact, save: (a, b) => save(request, review, a, b) });
      }
    } catch (error) {
      if (request === generation) fail(error);
    }
  }

  void Promise.resolve().then(() => load(0));
  return () => {
    generation++;
    clearTimeout(timer);
  };
}

export function useFieldReview(id: number, draft: Draft, onSaved: () => void) {
  const [review, setReview] = useState<Review>({ status: 'loading' });
  const saved = useEffectEvent(onSaved);
  const snapshot = useEffectEvent(() => draft);
  // The parent keys this session by draft contents, including the revision.
  useEffect(() => startReview(id, snapshot(), setReview, () => saved()), [id]);
  return review;
}

import { useEffect, useEffectEvent, useState } from 'react';

import { ApiError } from '../../../api/client';
import { confirmFields, previewFields, type Draft, type ImpactItem, type Preview } from './api';

export type Review =
  | { status: 'loading' | 'saving' }
  | { status: 'failed'; conflict: boolean; retry: () => Promise<void> }
  | { status: 'ready'; items: ImpactItem[]; save: (losses: boolean, schema: boolean) => Promise<void> };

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

  // The server answers in parts that cut a role in two, and only the last one lets the change be saved. All are read before one is shown.
  async function load(attempt: number) {
    if (attempt !== generation) return;
    const request = ++generation;
    expires = Date.now() + lifetime;
    timer = setTimeout(fail, lifetime);
    publish({ status: 'loading' });
    const items: ImpactItem[] = [];
    let total: number | undefined;
    let next: string | null = null;
    try {
      do {
        const page: Preview = await previewFields(id, draft, next ?? undefined);
        if (request !== generation) return;
        if (Date.now() >= expires || !valid(page, items.length, total)) return fail();
        items.push(...page.impact.items);
        total = page.impact.total;
        next = page.next;
        const { review } = page;
        if (review) publish({ status: 'ready', items, save: (a, b) => save(request, review, a, b) });
      } while (next);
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

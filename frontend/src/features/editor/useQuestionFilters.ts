import { useMemo, useState } from 'react';

import type { Question } from '../../api/types';
import { holdDrafts, toDrafts, toFilters } from './filterInput';
import { namedFilters } from './questionInput';
import { useFilterList } from './useFilterDrafts';

/** A question's filters, edited with the question and saved with it. */
export function useQuestionFilters(question: Question | null, admin: boolean) {
  const [initial] = useState(() => {
    const saved = question?.filters ?? [];
    // One whose values SQL they were not sent goes back as it was saved.
    return admin ? toDrafts(saved) : holdDrafts(toDrafts(saved), saved, false);
  });
  const [refused, setRefused] = useState(false);
  const list = useFilterList(() => initial, () => setRefused(false));
  const named = useMemo(() => namedFilters(toFilters(list.drafts)), [list.drafts]);
  return {
    ...list,
    named,
    dirty: JSON.stringify(list.drafts) !== JSON.stringify(initial),
    /** The last save was held for a filter. */
    refused,
    check: () => {
      const fine = list.check();
      setRefused(!fine);
      return fine;
    },
  };
}

export type QuestionFilterList = ReturnType<typeof useQuestionFilters>;

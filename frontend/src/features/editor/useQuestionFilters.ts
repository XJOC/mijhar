import { useMemo, useState } from 'react';

import type { Question } from '../../api/types';
import { holdDrafts, toDrafts, toFilters, validateFilterNames, validateRange, validateValuesSource, type FilterDraft } from './filterInput';
import { namedFilters } from './questionInput';
import { useFilterList } from './useFilterDrafts';

/** The first filter a save would be refused for, or -1. */
export function firstProblem(drafts: readonly FilterDraft[]): number {
  const found = [validateFilterNames(drafts), validateValuesSource(drafts), validateRange(drafts)];
  return drafts.findIndex((_, index) => found.some((errors) => errors[index] !== undefined));
}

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
    /** Before a save: marks what is wrong and opens the first filter that has it. */
    check: () => {
      const at = firstProblem(list.drafts);
      if (at >= 0) {
        list.select(at);
      }
      const fine = list.check();
      setRefused(!fine);
      return fine;
    },
  };
}

export type QuestionFilterList = ReturnType<typeof useQuestionFilters>;

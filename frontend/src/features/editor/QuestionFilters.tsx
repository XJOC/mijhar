import type { KeyboardEvent } from 'react';

import { t } from '../../i18n';
import { FilterWorkbench } from './FilterWorkbench';
import type { QuestionFilterList } from './useQuestionFilters';

/** Enter in a filter's field is that field's: it must not save the question and leave the page. */
function keepEnter(event: KeyboardEvent) {
  if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
    event.preventDefault();
  }
}

interface QuestionFiltersProps {
  filters: QuestionFilterList;
  /** The question's database, where a new values query starts. */
  projectId: number;
  previewPrimary: boolean;
}

/** "فلاتر السؤال": the dashboard editor's workbench over the question's own list, saved with the question. */
export function QuestionFilters({ filters, projectId, previewPrimary }: QuestionFiltersProps) {
  const { drafts, selected } = filters;
  return (
    <div onKeyDown={keepEnter} className="flex flex-col gap-3 border-b border-seam px-6 py-3 max-sheet:px-4.5 max-phone:px-3.5">
      <p className="max-w-[75ch] text-label text-muted text-pretty">{t('question.filters_intro')}</p>
      <FilterWorkbench
        drafts={drafts}
        selected={selected}
        current={drafts[selected]}
        errors={filters.errors}
        defaultProjectId={projectId}
        preview={filters.preview}
        previewPrimary={previewPrimary}
        // The tab is only there for whoever writes the question's SQL.
        queryLocked={false}
        onSelect={filters.select}
        onAdd={filters.add}
        onChange={(next) => filters.change(drafts.map((item, at) => (at === selected ? next : item)))}
        onRemove={() => filters.remove(selected)}
      />
    </div>
  );
}

import type { KeyboardEvent } from 'react';

import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { FilterList } from './FilterList';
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
  queryLocked: boolean;
}

/** "فلاتر السؤال": the dashboard editor's list and workbench over the question's own filters, saved with the question. */
export function QuestionFilters({ filters, projectId, previewPrimary, queryLocked }: QuestionFiltersProps) {
  const { drafts, selected } = filters;
  const current = drafts[selected];
  return (
    <div onKeyDown={keepEnter} className="flex flex-col gap-3 border-b border-seam px-6 py-3 max-sheet:px-4.5 max-phone:px-3.5">
      <p className="max-w-[75ch] text-label text-muted text-pretty">{t('question.filters_intro')}</p>
      <FilterList drafts={drafts} selected={selected} onSelect={filters.select} onAdd={filters.add} />
      {current !== undefined && (
        <FilterWorkbench
          drafts={drafts}
          selected={selected}
          current={current}
          errors={filters.errors}
          defaultProjectId={projectId}
          preview={filters.preview}
          previewPrimary={previewPrimary}
          queryLocked={queryLocked}
          onChange={(next) => filters.change(drafts.map((item, at) => (at === selected ? next : item)))}
        />
      )}
      {current !== undefined && current.kept === undefined && (
        <Button variant="danger" onClick={() => filters.remove(selected)} className="self-start">
          {t('filters.remove')}
        </Button>
      )}
    </div>
  );
}

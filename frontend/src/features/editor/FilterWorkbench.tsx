import type { MessageKey } from '../../i18n';
import { FilterRow } from './FilterRow';
import { rangeChoices, type FilterDraft } from './filterInput';
import { LinkedFilterPreview } from './LinkedFilterField';
import { filterLabel, type LinkEditor } from './linkedFilters';
import type { Preview } from './usePreview';
import { ValuesPreview } from './ValuesPreview';

interface FilterWorkbenchProps {
  link?: LinkEditor;
  drafts: readonly FilterDraft[];
  selected: number;
  /** The open filter. */
  current: FilterDraft;
  errors: { name: MessageKey | undefined; source: MessageKey | undefined; range: MessageKey | undefined };
  defaultProjectId: number | null;
  preview: Preview;
  previewPrimary: boolean;
  /** "From a query" is not this person's to pick. */
  queryLocked: boolean;
  onChange: (draft: FilterDraft) => void;
}

/** The open filter's settings, and for one that reads a query what it offers, beside them once both fit. */
export function FilterWorkbench({ drafts, selected, current, errors, defaultProjectId, preview, previewPrimary, queryLocked, link, onChange }: FilterWorkbenchProps) {
  // Never fall back to an independent query preview while a link is being repaired.
  const queried = current.source === 'query' && current.kept === undefined && (!link?.member || link.pair !== undefined);
  return (
    <div className="@container">
      <div className={queried ? 'grid grid-cols-1 items-start gap-x-6 gap-y-4 @min-[900px]:grid-cols-[minmax(0,1fr)_360px]' : 'max-w-3xl'}>
        <div className="@container min-w-0">
          <FilterRow
            // A filter's own fields, so what was being typed in one is never the next one's.
            key={selected}
            link={link}
            draft={current}
            nameError={errors.name}
            sourceError={errors.source}
            rangeError={errors.range}
            rangeChoices={rangeChoices(drafts, selected)}
            defaultProjectId={defaultProjectId}
            onChange={onChange}
            preview={preview}
            previewPrimary={previewPrimary}
            queryLocked={queryLocked}
          />
        </div>
        {queried &&
          (link?.pair ? (
            <LinkedFilterPreview pair={link.pair} />
          ) : (
            <ValuesPreview preview={preview} sql={current.querySql} label={filterLabel(current)} multiple={current.multiple} />
          ))}
      </div>
    </div>
  );
}

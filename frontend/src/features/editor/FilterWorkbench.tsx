import type { MessageKey } from '../../i18n';
import { useSubjectText } from '../questions/words';
import { ValuesPreview } from './ValuesPreview';
import { FilterList } from './FilterList';
import { FilterRow } from './FilterRow';
import { rangeChoices, type FilterDraft } from './filterInput';
import { LinkedFilterPreview } from './LinkedFilterField';
import { filterLabel, type LinkEditor } from './linkedFilters';
import type { Preview } from './usePreview';

// The admin page is narrower than the screen, so the columns follow the room the workbench has: the list
// beside the form, the preview under the form, then at inline-end once all three fit (300/420px; 260/340px below 1400px).
const GRID =
  'grid grid-cols-1 items-start gap-4 @min-[700px]:grid-cols-[260px_minmax(0,1fr)] @min-[1100px]:grid-cols-[260px_minmax(0,1fr)_340px] @min-[1400px]:grid-cols-[300px_minmax(0,1fr)_420px]';
const LIST = '@min-[700px]:col-start-1 @min-[700px]:row-span-2 @min-[1100px]:row-span-1';
const FORM = '@container @min-[700px]:col-start-2 @min-[700px]:row-start-1';
const PREVIEW = '@min-[700px]:col-start-2 @min-[700px]:row-start-2 @min-[1100px]:col-start-3 @min-[1100px]:row-start-1';

interface FilterWorkbenchProps {
  link?: LinkEditor;
  drafts: readonly FilterDraft[];
  selected: number;
  current: FilterDraft | undefined;
  errors: { name: MessageKey | undefined; source: MessageKey | undefined; range: MessageKey | undefined };
  defaultProjectId: number | null;
  preview: Preview;
  previewPrimary: boolean;
  /** "From a query" is not this person's to pick. */
  queryLocked: boolean;
  onSelect: (index: number) => void;
  onAdd: () => void;
  onChange: (draft: FilterDraft) => void;
  onRemove: () => void;
}

/** The list at inline-start, the selected filter's form, and for a query the values preview at inline-end (260/340px at 1240px and below). */
export function FilterWorkbench({ drafts, selected, current, errors, defaultProjectId, preview, previewPrimary, queryLocked, link, onSelect, onAdd, onChange, onRemove }: FilterWorkbenchProps) {
  // Never fall back to an independent query preview while a link is being repaired.
  const queried = current?.source === 'query' && current.kept === undefined && (!link?.member || link.pair !== undefined);
  const words = useSubjectText();
  return (
    <div className="@container">
      <div className={GRID}>
      <div className={LIST}>
        <FilterList drafts={drafts} selected={selected} onSelect={onSelect} onAdd={onAdd} />
      </div>
      {current === undefined ? (
        <p className="text-control text-muted @min-[700px]:col-start-2">{words('filters.empty')}</p>
      ) : (
        <>
          <div className={`${FORM} ${queried ? '' : '@min-[1100px]:col-span-2'}`}>
            <FilterRow
              link={link}
              draft={current}
              nameError={errors.name}
              sourceError={errors.source}
              rangeError={errors.range}
              rangeChoices={rangeChoices(drafts, selected)}
              defaultProjectId={defaultProjectId}
              onChange={onChange}
              onRemove={onRemove}
              preview={preview}
              previewPrimary={previewPrimary}
              queryLocked={queryLocked}
            />
          </div>
          {queried && (
            <div className={PREVIEW}>
              {link?.pair ? (
                <LinkedFilterPreview pair={link.pair} />
              ) : (
                <ValuesPreview preview={preview} sql={current.querySql} label={filterLabel(current)} multiple={current.multiple} />
              )}
            </div>
          )}
        </>
      )}
      </div>
    </div>
  );
}

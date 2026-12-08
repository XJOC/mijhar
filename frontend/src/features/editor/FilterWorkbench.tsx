import type { MessageKey } from '../../i18n';
import { t } from '../../i18n';
import { ValuesPreview } from './ValuesPreview';
import { FilterList } from './FilterList';
import { FilterRow } from './FilterRow';
import type { FilterDraft } from './filterInput';
import type { Preview } from './usePreview';

interface FilterWorkbenchProps {
  drafts: readonly FilterDraft[];
  selected: number;
  current: FilterDraft | undefined;
  errors: { name: MessageKey | undefined; source: MessageKey | undefined };
  defaultProjectId: number | null;
  preview: Preview;
  previewPrimary: boolean;
  onSelect: (index: number) => void;
  onAdd: () => void;
  onChange: (draft: FilterDraft) => void;
  onRemove: () => void;
}

/** The list at inline-start, the selected filter's form, and for a query the values preview at inline-end (260/340px at 1240px and below). */
export function FilterWorkbench({ drafts, selected, current, errors, defaultProjectId, preview, previewPrimary, onSelect, onAdd, onChange, onRemove }: FilterWorkbenchProps) {
  return (
    <div className="grid grid-cols-[300px_minmax(0,1fr)_420px] items-start gap-4 max-[1240px]:grid-cols-[260px_minmax(0,1fr)_340px] max-phone:grid-cols-1">
      <FilterList drafts={drafts} selected={selected} onSelect={onSelect} onAdd={onAdd} />
      {current === undefined ? (
        <p className="col-span-2 text-control text-muted max-phone:col-span-1">{t('filters.empty')}</p>
      ) : (
        <>
          <div className={current.source === 'query' ? '' : 'col-span-2 max-phone:col-span-1'}>
            <FilterRow
              draft={current}
              nameError={errors.name}
              sourceError={errors.source}
              defaultProjectId={defaultProjectId}
              onChange={onChange}
              onRemove={onRemove}
              preview={preview}
              previewPrimary={previewPrimary}
            />
          </div>
          {current.source === 'query' && (
            <ValuesPreview
              preview={preview}
              sql={current.querySql}
              label={current.label.trim() === '' ? current.name : current.label.trim()}
              multiple={current.multiple}
            />
          )}
        </>
      )}
    </div>
  );
}

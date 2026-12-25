import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { READ_ONLY_CHIP } from '../dashboards/filterChip';
import { useSubjectText } from '../questions/words';
import type { FilterDraft } from './filterInput';
import { filterTitles } from './linkedFilters';
import { NONE } from './useFilterDrafts';

const CHIP = `${READ_ONLY_CHIP} max-w-full font-medium transition-colors duration-150 ease-standard hover:bg-panel-2`;

interface FilterListProps {
  drafts: readonly FilterDraft[];
  selected: number;
  onSelect: (index: number) => void;
  onAdd: () => void;
}

/** The filters as the chips a reader sees over the answers. One is pressed to open its settings, and again to close them. */
export function FilterList({ drafts, selected, onSelect, onAdd }: FilterListProps) {
  const words = useSubjectText();
  const titleFor = filterTitles(drafts);
  return (
    <ol aria-label={words('filters.list')} className="flex min-w-0 flex-wrap items-center gap-2">
      {drafts.map((draft, index) => (
        // Drafts have no id until saved; position is their identity here, as in the form.
        <li key={index} className="min-w-0 max-w-full">
          <button type="button" aria-expanded={index === selected} onClick={() => onSelect(index === selected ? NONE : index)} className={`${CHIP} group aria-expanded:border-accent`}>
            {draft.kept !== undefined && <Icon name="lock" size={16} className="text-muted" />}
            <bdi className="truncate">{titleFor(draft) || t('filters.untitled')}</bdi>
            <Icon name="chevronDown" size={16} className="text-muted transition-transform duration-150 ease-standard group-aria-expanded:rotate-180" />
          </button>
        </li>
      ))}
      <li>
        <button type="button" onClick={onAdd} className={`${CHIP} border-dashed bg-transparent text-ink-2`}>
          <Icon name="plus" size={16} />
          {t('filters.add')}
        </button>
      </li>
    </ol>
  );
}

import { Button } from '../../components/Button';
import { Icon, type IconName } from '../../components/icons';
import { t } from '../../i18n';
import { useSubjectText } from '../questions/words';
import type { FilterDraft, ValuesSource } from './filterInput';
import { SOURCE_LABEL } from './ValuesSource';

const SOURCE_ICON: Record<ValuesSource, IconName> = { typed: 'edit', fixed: 'bulletList', query: 'database' };

const ITEM =
  'flex w-full min-w-0 items-center gap-2.5 rounded-md px-3 py-2 text-start transition-colors duration-150 ease-standard hover:bg-panel-2 aria-[current=true]:bg-accent-wash aria-[current=true]:shadow-[inset_0_0_0_1px_var(--color-accent)] max-phone:h-11 max-phone:w-auto max-phone:shrink-0';

interface FilterListProps {
  drafts: readonly FilterDraft[];
  selected: number;
  onSelect: (index: number) => void;
  onAdd: () => void;
}

/** The dashboard's filters as a list to pick one from, then "add a filter" (a row of items on phones). */
export function FilterList({ drafts, selected, onSelect, onAdd }: FilterListProps) {
  const words = useSubjectText();
  return (
    <nav aria-label={words('filters.list')} className="flex flex-col gap-2 max-phone:flex-row max-phone:items-center max-phone:overflow-x-auto">
      <ol className="flex flex-col gap-1 max-phone:flex-row">
        {drafts.map((draft, index) => {
          const title = draft.label.trim() === '' ? draft.name : draft.label.trim();
          return (
            // Drafts have no id until saved; position is their identity here, as in the form.
            <li key={index} className="min-w-0">
              <button type="button" aria-current={index === selected} onClick={() => onSelect(index)} className={ITEM}>
                <Icon name={draft.kept === undefined ? SOURCE_ICON[draft.source] : 'lock'} className="text-muted" />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-control font-medium">{title === '' ? t('filters.untitled') : title}</span>
                  <span className="truncate text-label-small text-muted max-phone:hidden">
                    {t(SOURCE_LABEL[draft.source])}
                    {draft.name !== '' && (
                      <>
                        {' · '}
                        <code dir="ltr" className="font-mono text-mono-small">
                          {draft.name}
                        </code>
                      </>
                    )}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <Button onClick={onAdd} className="self-start">
        {t('filters.add')}
      </Button>
    </nav>
  );
}

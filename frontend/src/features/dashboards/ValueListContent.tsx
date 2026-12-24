import { useEffect, useId, useRef, type Ref } from 'react';

import { Button } from '../../components/Button';
import { t } from '../../i18n';
import type { ValueList } from './valueList';
import { ChosenPane } from './ValueChosen';
import { ValueFooter } from './ValueFooter';
import { NoMatchNote } from './ValueNotes';
import { RowList, SearchBox } from './ValueRows';
import type { ListRow } from './listRows';
import { sameSelection } from './valueSelection';
import { SEARCH_FROM, useListState, type ListState } from './useListState';

interface ValueListContentProps {
  name: string;
  linked?: boolean;
  list: ValueList;
  multiple: boolean;
  applied: readonly string[];
  fetchedAt: number;
  onApply: (values: string[]) => void;
  onClose: () => void;
}

interface ListAreaProps {
  name: string;
  list: ValueList;
  multiple: boolean;
  applied: readonly string[];
  searchable: boolean;
  listId: string;
  boxRef: Ref<HTMLDivElement>;
  state: ListState;
}

/** The rows, or the note for a search that matched nothing, beside the chosen pane of a multiple choice. */
function ListArea({ name, list, multiple, applied, searchable, listId, boxRef, state }: ListAreaProps) {
  const labelOf = (value: string) => list.options.find((option) => option.value === value)?.label;
  const selected = (row: ListRow) => {
    if (multiple) {
      return state.draft.includes(row.value);
    }
    return row.all === true ? applied.length === 0 : applied[0] === row.value;
  };
  return (
    <div
      className={`grid min-h-0 flex-1 ${searchable ? 'border-t border-seam' : ''} ${multiple ? 'grid-cols-[minmax(0,1fr)_200px] max-phone:flex max-phone:flex-col' : ''}`}
    >
      {state.rows.length === 0 ? (
        <NoMatchNote query={state.query} list={list} onUseTyped={state.applyTyped} />
      ) : (
        <RowList
          id={listId}
          label={t('valuelist.list_label').replace('{name}', name)}
          multiple={multiple}
          rows={state.rows}
          total={state.total}
          isSelected={selected}
          activeIndex={state.active}
          keyboard={searchable ? undefined : { onKeyDown: state.onKeyDown, ref: boxRef }}
          onPick={state.choose}
        />
      )}
      {multiple && (
        <ChosenPane
          values={state.draft}
          labelOf={labelOf}
          gone={state.gone}
          changes={state.changes}
          onRemove={(value) => state.setDraft((current) => current.filter((item) => item !== value))}
          onClear={() => state.setDraft([])}
        />
      )}
    </div>
  );
}

/** The loaded list: search, rows, the chosen pane of a multiple choice, and the footer. */
export function ValueListContent({ name, linked, list, multiple, applied, fetchedAt, onApply, onClose }: ValueListContentProps) {
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const state = useListState({ list, multiple, applied, onApply });
  const searchable = list.options.length >= SEARCH_FROM;

  // The search takes the keyboard when it exists; a short list's own rows take it otherwise.
  useEffect(() => {
    (searchable ? input.current : box.current)?.focus({ preventScroll: true });
  }, [searchable]);
  useEffect(() => {
    if (state.active >= 0) {
      document.getElementById(`${listId}-${String(state.active)}`)?.scrollIntoView({ block: 'nearest' });
    }
  }, [listId, state.active]);

  const activeId = state.active >= 0 ? `${listId}-${String(state.active)}` : undefined;
  const changed = !sameSelection(state.draft, applied);
  return (
    <>
      {searchable && (
        <SearchBox
          linked={linked}
          inputRef={input}
          value={state.query}
          onChange={state.setQuery}
          onKeyDown={state.onKeyDown}
          placeholder={t('valuelist.search').replace('{name}', name)}
          listId={listId}
          activeId={activeId}
        />
      )}
      <ListArea
        name={name}
        list={list}
        multiple={multiple}
        applied={applied}
        searchable={searchable}
        listId={listId}
        boxRef={box}
        state={state}
      />
      <ValueFooter list={list} matches={state.query.trim() === '' ? null : state.total} fetchedAt={fetchedAt}>
        {multiple && (
          <>
            <Button onClick={onClose} className="max-phone:h-11">
              {t('action.cancel')}
            </Button>
            <Button variant={changed ? 'primary' : 'secondary'} disabled={!changed} onClick={() => onApply(state.draft)} className="max-phone:h-11 max-phone:flex-1">
              {t('valuelist.apply')}
            </Button>
          </>
        )}
      </ValueFooter>
    </>
  );
}

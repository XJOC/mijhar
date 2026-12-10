import type { DashboardFilter } from '../../api/types';
import { t } from '../../i18n';
import type { FilterOwner, FilterValuesQuery } from './useFilterValues';
import { SEARCH_FROM } from './useListState';
import { ValueListContent } from './ValueListContent';
import { EmptyNote, FailedNote, LoadingRows, ProblemNote } from './ValueNotes';
import { ValuePanelShell, type PanelShape } from './ValuePanelShell';
import { SearchBox } from './ValueRows';

interface ValueListPanelProps {
  /** The id the chip's `aria-controls` points at. */
  id: string;
  filter: DashboardFilter;
  applied: readonly string[];
  query: FilterValuesQuery;
  /** The filter's owner when the viewer may edit its source, who gets the way to its setup. */
  setupFor: FilterOwner | null;
  onApply: (values: string[]) => void;
  onClose: () => void;
}

function shapeOf(filter: DashboardFilter, query: FilterValuesQuery): PanelShape {
  if (filter.multiple) {
    return 'multi';
  }
  const read = query.data;
  return read?.ok === true && read.list.options.length < SEARCH_FROM ? 'short' : 'single';
}

function PanelBody({ filter, applied, query, setupFor, onApply, onClose }: Omit<ValueListPanelProps, 'id'>) {
  const read = query.data;
  if (query.isError) {
    return (
      <FailedNote
        name={filter.label}
        setupFor={setupFor}
        error={query.error}
        hasValues={applied.length > 0}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (read === undefined) {
    return (
      <>
        <SearchBox inputRef={null} value="" onChange={() => undefined} onKeyDown={() => undefined} placeholder={t('valuelist.search_loading')} listId="" activeId={undefined} disabled />
        <LoadingRows multiple={filter.multiple} />
      </>
    );
  }
  if (!read.ok) {
    return <ProblemNote message={read.problem} setupFor={setupFor} />;
  }
  if (read.list.options.length === 0) {
    return <EmptyNote name={filter.label} setupFor={setupFor} />;
  }
  return (
    <ValueListContent
      name={filter.label}
      list={read.list}
      multiple={filter.multiple}
      applied={applied}
      fetchedAt={query.dataUpdatedAt}
      onApply={onApply}
      onClose={onClose}
    />
  );
}

/**
 * The value panel of a list filter (DESIGN.md, Filter value list). It is
 * loaded only when a viewer opens the filter, so a viewer who never does
 * downloads none of it.
 */
export function ValueListPanel(props: ValueListPanelProps) {
  return (
    <ValuePanelShell id={props.id} label={props.filter.label} shape={shapeOf(props.filter, props.query)} onClose={props.onClose}>
      <PanelBody {...props} />
    </ValuePanelShell>
  );
}

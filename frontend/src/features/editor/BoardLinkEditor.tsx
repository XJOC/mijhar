import { useQuery } from '@tanstack/react-query';
import { useId, type ReactNode } from 'react';

import type { BoardLink, DashboardFilter, QueryResult, VisualConfig } from '../../api/types';
import { Button } from '../../components/Button';
import { Skeleton } from '../../components/Skeleton';
import { tableColumns } from '../../components/tableColumns';
import { t } from '../../i18n';
import { fill } from '../dashboards/drill';
import { peekDashboard, peekQueryKey } from '../dashboards/useDashboard';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { chooseDestination, destinations, filterChoices, linkFilterName, linkMark, mapApplied, markColumn } from './boardLinkDraft';
import { SETTINGS_SELECT } from './columnControls';

interface EditorProps {
  sourceId: number;
  column: string | null;
  table: boolean;
  result: QueryResult | null;
  filters: readonly DashboardFilter[];
  visual: VisualConfig;
  onVisual: (visual: VisualConfig) => void;
}

interface PickProps {
  label: string;
  value: string;
  onPick: (value: string) => void;
  required?: boolean;
  children: ReactNode;
}

function Pick({ label, value, onPick, required, children }: PickProps) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-body font-medium">{label}</label>
      <select id={id} className={`${SETTINGS_SELECT} min-h-11 min-w-0`} value={value} required={required}
        aria-invalid={required && !value} onChange={(event) => onPick(event.currentTarget.value)}>
        {children}
      </select>
    </div>
  );
}

function Retry({ message, retry }: { message: string; retry: () => void }) {
  return (
    <>
      <p role="alert" className="text-body text-down">{message}</p>
      <Button onClick={retry} className="min-h-11">{t('action.retry')}</Button>
    </>
  );
}

interface MappingProps extends EditorProps {
  link: BoardLink;
  targets: readonly DashboardFilter[];
}

function AppliedFilters({ link, filters, targets, visual, onVisual }: MappingProps) {
  const { rows, invalid } = filterChoices(link, filters, targets);
  if (invalid) {
    return (
      <>
        <p role="alert" className="text-body text-down">{t('linkDraft.review')}</p>
        <Button className="h-auto min-h-11 whitespace-normal" onClick={() => onVisual({ ...visual, board_link: { ...link, filters: [] } })}>
          {t('linkDraft.clearFilters')}
        </Button>
      </>
    );
  }
  const choices = rows.filter(({ options }) => options.length);
  const excluded = rows.filter(({ options }) => !options.length).map(({ from }) => from.label);
  return (
    <>
      {choices.length > 0 && (
        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="mb-1 text-control font-medium text-ink-2">{t('linkDraft.optional')}</legend>
          {choices.map(({ from, selected, options }) => (
            <Pick key={from.name} label={from.label} value={selected ?? ''}
              onPick={(name) => onVisual(mapApplied(visual, from.name, name))}>
              <option value="">{t('linkDraft.skip')}</option>
              {options.map((to) => <option key={to.name} value={to.name}>{to.label}</option>)}
            </Pick>
          ))}
        </fieldset>
      )}
      {excluded.length > 0 && <p className="text-control text-ink-2">{fill(t('linkDraft.excluded'), { labels: excluded.join(t('linkDraft.separator')) })}</p>}
      {targets.length > 1 && <p className="text-control text-ink-2">{t('linkDraft.defaults')}</p>}
    </>
  );
}

function Fields(props: MappingProps) {
  const { targets, visual, onVisual, table, result } = props;
  if (!targets.length) return <p role="status">{t('linkDraft.noFields')}</p>;
  const columns = table && result ? tableColumns(result.columns, visual.table_columns)
    .filter(({ name }) => markColumn(name, result, visual.y) !== null) : null;
  const column = columns && !columns.some(({ name }) => name === visual.x) ? null : markColumn(props.column, result, visual.y);
  if (!column && !columns?.length) return <p role="status">{t('linkDraft.needColumn')}</p>;
  return (
    <>
      {columns && (
        <Pick label={t('linkDraft.tableColumn')} value={column ?? ''} required onPick={(x) => onVisual({ ...visual, x })}>
          <option value="" disabled>{t('linkDraft.chooseColumn')}</option>
          {columns.map(({ name }) => <option key={name} value={name}>{name}</option>)}
        </Pick>
      )}
      {column && <MarkField {...props} column={column} />}
    </>
  );
}

function MarkField(props: MappingProps & { column: string }) {
  const { targets, visual, link, onVisual, column } = props;
  const taken = new Set(link.filters.map((pair) => pair.target));
  const options = targets.filter((filter) => !taken.has(filter.name));
  const matches = visual.x === column && link.column === column && options.some((filter) => filter.name === link.target);
  return (
    <>
      {link.target && !matches && <p role="alert" className="text-body text-down">{t('linkDraft.review')}</p>}
      <Pick label={fill(t('linkDraft.mark'), { column })} value={matches ? link.target : ''} required
        onPick={(name) => onVisual(linkMark(visual, column, name))}>
        <option value="" disabled>{t('linkDraft.choose')}</option>
        {options.map((target) => <option key={target.name} value={target.name}>{target.label}</option>)}
      </Pick>
      {visual.x === null && <p className="text-control text-ink-2">{fill(t('linkDraft.pin'), { column })}</p>}
      {(matches || link.filters.length > 0) && <AppliedFilters {...props} />}
    </>
  );
}

// Recheck a selection independently of any older browsing peek. Keep just the selected board's fields until it closes.
function useDestination(id: number | undefined) {
  return useQuery({
    queryKey: [...peekQueryKey(id ?? 0), 'link-draft'],
    enabled: id !== undefined,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const { id: dashboardId, folder_id, title, filters } = await peekDashboard(id ?? 0, signal);
      return { id: dashboardId, folder_id, title, filters };
    },
  });
}

function Destination(props: EditorProps & { choices: NonNullable<ReturnType<typeof destinations>>; retry: () => void }) {
  const { choices, retry, visual, onVisual } = props;
  const link = visual.board_link;
  const selected = choices.find(({ boards }) => boards.some(({ id }) => id === link?.dashboard_id));
  const peek = useDestination(selected && link?.dashboard_id);
  const loading = selected && (peek.isPending || peek.isFetching);
  const board = selected && peek.isSuccess && !loading && peek.data.id === link?.dashboard_id &&
    peek.data.folder_id === selected.folder ? peek.data : null;
  const unavailable = link && !loading && !board;

  function select(value: string) {
    if (value && !choices.some(({ boards }) => boards.some(({ id }) => String(id) === value))) return;
    if (unavailable) retry();
    onVisual(chooseDestination(visual, value ? Number(value) : null));
  }

  return (
    <>
      <Pick label={t('linkDraft.destination')} value={unavailable ? 'unavailable' : String(link?.dashboard_id ?? '')} onPick={select}>
        <option value="">{t('linkDraft.none')}</option>
        {unavailable && <option value="unavailable" disabled>{t('linkDraft.unavailable')}</option>}
        {choices.map(({ folder, name, boards }) => {
          const visible = unavailable ? boards.filter(({ id }) => id !== link.dashboard_id) : boards;
          if (!visible.length) return null;
          return (
            <optgroup key={folder} label={name}>
              {visible.map(({ id, title }) => (
                <option key={id} value={id}>{id === link?.dashboard_id ? board?.title ?? t('state.loading') : title}</option>
              ))}
            </optgroup>
          );
        })}
      </Pick>
      {link && <p className="text-control text-ink-2">{t('linkDraft.access')}</p>}
      {loading && <Skeleton lines={2} />}
      {unavailable && <Retry message={t('linkDraft.unavailable')} retry={selected && peek.isError ? () => void peek.refetch() : retry} />}
      {board && link && (
        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="mb-1 max-w-full text-body font-medium wrap-anywhere"><bdi>{board.title}</bdi></legend>
          <Fields {...props} link={link} targets={board.filters.filter(({ name }) => linkFilterName(name))} />
        </fieldset>
      )}
    </>
  );
}

export function BoardLinkEditor(props: EditorProps) {
  const tree = useWorkspaceTree();
  const retry = () => void tree.refetch();
  if (tree.isPending || tree.isFetching) return <Skeleton lines={2} />;
  if (tree.isError) return <Retry message={t('linkDraft.failed')} retry={retry} />;
  const choices = destinations(tree.data, props.sourceId);
  if (!choices) return null;
  if (!choices.length && !props.visual.board_link) return <p role="status" className="text-control text-ink-2">{t('linkDraft.empty')}</p>;
  return <Destination {...props} choices={choices} retry={retry} />;
}

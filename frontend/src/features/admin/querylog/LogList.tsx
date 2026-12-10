import { CardsTable } from './CardsTable';
import { nextSort, type CardSort } from './cardsOrder';
import { ListSkeleton, LoadError, NewLog, NoRuns } from './LogStates';
import { scopeText } from './logWords';
import { RunsTable } from './RunsTable';
import type { Shown } from './screenModel';
import type { LogScreen, Phase } from './useLogScreen';
import type { LogViewControls } from './useLogView';
import type { Paging } from './usePaging';

interface LogListProps {
  phase: Phase;
  screen: LogScreen;
  controls: LogViewControls;
  paging: Paging;
  shown: Shown | null;
  /** The inspector is a sheet, so walking the rows must not open it. */
  sheet: boolean;
  now: Date;
  sort: CardSort | null;
  onSort: (sort: CardSort | null) => void;
}

function Cards({ screen, controls, shown, sheet, now, sort, onSort }: LogListProps) {
  const { view, select } = controls;
  // A run opened from a card's strip keeps that card's row selected.
  const selected = shown === null ? null : shown.kind === 'group' ? shown.group.key : shown.from;
  const open = (key: string) => select({ kind: 'group', key });
  return (
    <CardsTable
      attention={screen.attention}
      others={screen.others}
      received={screen.received}
      selected={selected}
      sort={sort}
      scope={scopeText(view, true)}
      statusFiltered={view.status.length > 0}
      now={now}
      onSort={(by) => onSort(nextSort(sort, by))}
      onOpen={open}
      onMove={(key) => !sheet && open(key)}
      onPickRun={(key, id) => select({ kind: 'run', id, from: key })}
    />
  );
}

function Runs({ screen, controls, paging, shown, sheet, now }: LogListProps) {
  const open = (id: number) => controls.select({ kind: 'run', id, from: null });
  if (screen.page === undefined) {
    return null;
  }
  return <RunsTable page={screen.page} paging={paging} selected={shown?.kind === 'run' ? shown.id : null} now={now} onOpen={open} onMove={(id) => !sheet && open(id)} />;
}

/** The list in whichever of its states it is. */
export function LogList(props: LogListProps) {
  const { phase, screen, controls } = props;
  switch (phase) {
    case 'loading':
      return <ListSkeleton />;
    case 'error':
      return <LoadError error={screen.error} onRetry={screen.retry} />;
    case 'fresh':
      return <NewLog />;
    case 'none':
      return <NoRuns view={controls.view} onClear={controls.clear} onLongest={() => controls.filter({ period: '90d' })} />;
    default:
      return controls.view.tab === 'cards' ? <Cards {...props} /> : <Runs {...props} />;
  }
}

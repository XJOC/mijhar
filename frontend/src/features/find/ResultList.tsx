import { ResultRow } from './ResultRow';
import type { Row } from './rows';

export interface ListGroup {
  key: string;
  heading: string;
  rows: readonly Row[];
}

export function optionId(listId: string, row: Row): string {
  return `${listId}-${row.key}`;
}

interface ResultListProps {
  id: string;
  label: string;
  groups: readonly ListGroup[];
  words: readonly string[];
  /** The key of the selected row. */
  activeKey: string | undefined;
  retrying: boolean;
  onHover: (row: Row) => void;
  onChoose: (row: Row) => void;
}

/** The listbox the input drives: each group under its heading. */
export function ResultList({ id, label, groups, words, activeKey, retrying, onHover, onChoose }: ResultListProps) {
  return (
    // A press on a row must not take focus from the input that drives the list.
    <div id={id} role="listbox" aria-label={label} onMouseDown={(event) => event.preventDefault()}>
      {groups.map((group) => (
        <div key={group.key} role="group" aria-labelledby={`${id}-${group.key}`}>
          <div id={`${id}-${group.key}`} role="presentation" className="px-4 pt-2.5 pb-1 text-label text-muted">
            {group.heading}
          </div>
          {group.rows.map((row) => (
            <ResultRow
              key={row.key}
              row={row}
              id={optionId(id, row)}
              words={words}
              active={row.key === activeKey}
              retrying={retrying}
              onHover={() => onHover(row)}
              onChoose={() => onChoose(row)}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

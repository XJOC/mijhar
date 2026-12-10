// The scrolling part of the search: what was opened lately before typing, then the matches.
import { t } from '../../i18n';
import type { Matches } from './matches';
import { ResultList, type ListGroup } from './ResultList';
import type { Listing, Row, RowGroup } from './rows';
import { Failed, FirstTime, LoadingRows, NoResults } from './SearchStates';
import type { Find } from './useFind';

export interface BodyProps {
  find: Find;
  listId: string;
  /** The person may browse a database, so the words name tables. */
  tables: boolean;
  viewer: boolean;
  onChoose: (row: Row) => void;
}

function List({ find, listId, groups, words, onChoose }: Pick<BodyProps, 'find' | 'listId' | 'onChoose'> & { groups: ListGroup[]; words: readonly string[] }) {
  return (
    <ResultList
      id={listId}
      label={t('find.list')}
      groups={groups}
      words={words}
      activeKey={find.activeRow?.key}
      retrying={find.index.isFetching}
      onHover={find.select}
      onChoose={onChoose}
    />
  );
}

function Recent({ find, listId, tables, onChoose }: BodyProps) {
  const { recent, tree, rows } = find.opened;
  if (rows === undefined) {
    const failed = recent.isError || tree.isError;
    const retry = () => void (recent.isError ? recent.refetch() : tree.refetch());
    return failed ? <Failed message="find.recent_failed" onRetry={retry} retrying={recent.isFetching || tree.isFetching} /> : <LoadingRows />;
  }
  if (rows.length === 0) {
    return <FirstTime tables={tables} />;
  }
  return <List find={find} listId={listId} groups={[{ key: 'recent', heading: t('find.recent'), rows }]} words={[]} onChoose={onChoose} />;
}

const heading = (group: RowGroup) => (group.kind === 'database' ? t('find.tables_of').replace('{name}', group.name) : group.name);

/** Under the list: that it was cut, and that the index itself stops at the server's limit. */
function Notes({ listing, matches, find }: { listing: Listing; matches: Matches; find: Find }) {
  const cards = find.tab === 'all' || find.tab === 'card';
  const leftOut = cards && matches.words.length > 0 && find.index.data?.truncated === true;
  return (
    <>
      {listing.cut && <p className="px-4 pt-2.5 pb-1 text-label text-muted">{t('find.cut')}</p>}
      {leftOut && <p className="px-4 pt-2.5 pb-1 text-label text-muted">{t('find.cards_left_out')}</p>}
    </>
  );
}

function Results({ find, listId, viewer, onChoose }: BodyProps) {
  const { index, matches, listing, tab } = find;
  if (matches === undefined || listing === undefined) {
    return index.isError ? <Failed message="find.failed" onRetry={() => void index.refetch()} retrying={index.isFetching} /> : <LoadingRows />;
  }
  const found = tab === 'all' ? matches.counts.all : matches.counts[tab];
  return (
    <>
      {found === 0 && <NoResults query={find.query.trim()} tab={tab} counts={matches.counts} viewer={viewer} onShowAll={() => find.openTab('all')} />}
      <List
        find={find}
        listId={listId}
        groups={listing.groups.map((group) => ({ key: group.key, heading: heading(group), rows: group.rows }))}
        words={matches.words}
        onChoose={onChoose}
      />
      <Notes listing={listing} matches={matches} find={find} />
    </>
  );
}

export function SearchBody(props: BodyProps) {
  return props.find.typing ? <Results {...props} /> : <Recent {...props} />;
}

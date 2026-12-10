import { useState } from 'react';

import type { LogFacets } from '../../../api/queryLog';
import { inputClass } from '../../../components/form';
import { Skeleton } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { useWorkspaceTree } from '../../workspace/useWorkspaceTree';
import { useUsers } from '../adminQueries';
import { FilterChip, MenuList, MenuOption, MenuSeam } from './FilterChip';

// The user and the database are one value each.

interface SingleFilterProps {
  facets: LogFacets | undefined;
  picked: number | null;
  onChange: (picked: number | null) => void;
  onMenu: (open: boolean) => void;
}

interface Person {
  id: number;
  name: string;
  email: string | null;
  runs: number;
}

function people(users: LogFacets['user']): Person[] {
  return users.map((user) => ({
    id: user.id,
    // The deleted users are one entry with no name.
    name: user.id === 0 ? t('querylog.deleted_user') : user.name === null || user.name === '' ? (user.email ?? '') : user.name,
    email: user.email,
    runs: user.runs,
  }));
}

/** The chip's name: from the counts, else from the users list, which also knows those with no run here. */
function usePickedName({ facets, picked }: Pick<SingleFilterProps, 'facets' | 'picked'>): string {
  const counted = facets?.user.find((user) => user.id === picked);
  const users = useUsers(picked !== null && picked !== 0 && counted === undefined);
  if (picked === null) {
    return t('querylog.all');
  }
  if (picked === 0) {
    return t('querylog.deleted_user');
  }
  const user = counted ?? users.data?.find((each) => each.id === picked);
  return user === undefined ? '…' : (user.name || user.email) ?? '…';
}

function UserOptions({ facets, picked, total, choose }: { facets: LogFacets; picked: number | null; total: number | null; choose: (id: number | null) => void }) {
  const [search, setSearch] = useState('');
  const needle = search.trim().toLocaleLowerCase();
  const shown = people(facets.user).filter((person) => `${person.name} ${person.email ?? ''}`.toLocaleLowerCase().includes(needle));
  return (
    <>
      <input
        type="search"
        autoFocus
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={t('querylog.user_search')}
        aria-label={t('querylog.user_search')}
        className={`${inputClass} mb-1`}
      />
      <MenuList label={t('querylog.filter.user')}>
        {needle === '' && (
          <>
            <MenuOption kind="radio" checked={picked === null} label={t('querylog.all')} runs={total} onClick={() => choose(null)} />
            <MenuSeam />
          </>
        )}
        {shown.map((person) => (
          <MenuOption
            key={person.id}
            kind="radio"
            checked={picked === person.id}
            label={person.name}
            help={person.id === 0 ? t('querylog.deleted_user_help') : <bdi dir="ltr">{person.email}</bdi>}
            runs={person.runs}
            onClick={() => choose(person.id)}
          />
        ))}
        {shown.length === 0 && needle !== '' && <p className="px-2.5 py-2 text-label text-muted">{t('querylog.user_none')}</p>}
      </MenuList>
    </>
  );
}

/**
 * `total` is the runs under every other filter. The counts by user leave out links, reports and alerts, so with a
 * user picked there is no true figure for "all", and none is shown.
 */
export function UserFilter({ facets, picked, onChange, onMenu, total }: SingleFilterProps & { total: number | null }) {
  const name = usePickedName({ facets, picked });
  return (
    <FilterChip label={t('querylog.filter.user')} value={name} active={picked !== null} named onMenu={onMenu}>
      {(close) =>
        facets === undefined ? (
          <div className="p-2.5">
            <Skeleton lines={4} />
          </div>
        ) : (
          <UserOptions
            facets={facets}
            picked={picked}
            total={picked === null ? total : null}
            choose={(id) => {
              onChange(id);
              close();
            }}
          />
        )
      }
    </FilterChip>
  );
}

export function DatabaseFilter({ facets, picked, onChange, onMenu }: SingleFilterProps) {
  // An admin's tree holds every database, so it can name one with no run here.
  const tree = useWorkspaceTree();
  const named = facets?.project.find((database) => database.id === picked) ?? tree.data?.databases.find((database) => database.id === picked);
  const value = picked === null ? t('querylog.all') : (named?.name ?? '…');
  const total = facets?.project.reduce((sum, database) => sum + database.runs, 0) ?? null;
  return (
    <FilterChip label={t('querylog.filter.project')} value={value} active={picked !== null} named onMenu={onMenu}>
      {(close) => {
        const choose = (id: number | null) => {
          onChange(id);
          close();
        };
        return (
          <MenuList label={t('querylog.filter.project')}>
            <MenuOption kind="radio" checked={picked === null} label={t('querylog.all')} runs={total} autoFocus={picked === null} onClick={() => choose(null)} />
            <MenuSeam />
            {facets?.project.map((database) => (
              <MenuOption key={database.id} kind="radio" checked={picked === database.id} label={database.name} runs={database.runs} autoFocus={picked === database.id} onClick={() => choose(database.id)} />
            ))}
          </MenuList>
        );
      }}
    </FilterChip>
  );
}

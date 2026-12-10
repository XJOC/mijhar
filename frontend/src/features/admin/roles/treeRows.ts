import { plural, t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { foldText } from '../../dashboards/valueSearch';
import { underIds, withAncestors, type FolderIndex, type FolderNode } from './folderIndex';
import { accessOf, adds, type FolderAccess, type Grants, type Level } from './grants';
import { quotedList } from './sentence';

export type TreeView = 'granted' | 'all';

export interface TreeState {
  view: TreeView;
  search: string;
  /** Folders opened or closed by hand; the rest open when something under them is granted. */
  open: ReadonlyMap<number, boolean>;
  /** Folders changed since the last save, so a removed grant stays on screen until then. */
  touched: ReadonlySet<number>;
}

/** The line under a folder's name; `later` adds "and what is made later" where there is room. */
export interface RowNote {
  text: string;
  later: boolean;
}

export interface TreeRow {
  node: FolderNode;
  access: FolderAccess;
  own: Level | undefined;
  /** The folder above that already gives access here, by name; null with none. */
  from: string | null;
  expandable: boolean;
  open: boolean;
  matched: boolean;
  note: RowNote | null;
  /** The rows under it; empty while it is closed. */
  rows: TreeRow[];
}

export function matchesName(name: string, search: string): boolean {
  return foldText(name).text.includes(foldText(search.trim()).text);
}

interface Walk {
  index: FolderIndex;
  grants: Grants;
  access: ReadonlyMap<number, FolderAccess>;
  state: TreeState;
  searching: boolean;
  matched: ReadonlySet<number>;
  /** The matched or changed folders with those above them. */
  reaches: ReadonlySet<number>;
}

function nameOf(walk: Walk, id: number): string {
  return walk.index.nodes.get(id)?.name ?? '';
}

function noteOf(walk: Walk, node: FolderNode, open: boolean): RowNote | null {
  const access = accessOf(walk.access, node.id);
  const plain = (text: string) => ({ text, later: false });
  if (adds(walk.grants.folders.get(node.id), access.above)) {
    return node.under > 0 ? { text: plural('roles.includes', node.under, String(node.under)), later: true } : null;
  }
  const granted = open ? [] : underIds(walk.index, node.id).filter((id) => walk.grants.folders.has(id));
  const first = (ids: readonly number[]) => quotedList(ids.slice(0, 2).map((id) => nameOf(walk, id)));
  if (access.level === 'no' && access.grantBelow) {
    return plain(granted.length === 0 ? t('roles.sees_name') : fill(t('roles.sees_name_holding'), { names: first(granted) }));
  }
  const built = granted.filter((id) => walk.grants.folders.get(id) === 'build');
  if (built.length > 0) {
    return plain(fill(t('roles.holds_build'), { names: first(built) }));
  }
  return !open && node.under > 0 && access.level === 'no' ? plain(plural('browse.folders_count', node.under, String(node.under))) : null;
}

function shown(walk: Walk, id: number): boolean {
  if (walk.searching) {
    return walk.reaches.has(id);
  }
  if (walk.state.view === 'all') {
    return true;
  }
  const access = accessOf(walk.access, id);
  return access.level !== 'no' || access.grantBelow || walk.reaches.has(id);
}

function rowOf(walk: Walk, id: number): TreeRow[] {
  const node = walk.index.nodes.get(id);
  if (node === undefined || !shown(walk, id)) {
    return [];
  }
  const access = accessOf(walk.access, id);
  const kids = node.children.filter((child) => shown(walk, child));
  const wanted = walk.searching ? kids.length > 0 : (walk.state.open.get(id) ?? access.grantBelow);
  const open = kids.length > 0 && wanted;
  const above = node.parent === null ? null : accessOf(walk.access, node.parent).source;
  return [
    {
      node,
      access,
      own: walk.grants.folders.get(id),
      from: above === null ? null : nameOf(walk, above),
      expandable: kids.length > 0,
      open,
      matched: walk.matched.has(id),
      note: noteOf(walk, node, open),
      rows: open ? kids.flatMap((child) => rowOf(walk, child)) : [],
    },
  ];
}

/** The rows of the role editor's tree: what the view or the search shows, each with what it says. */
export function treeRows(index: FolderIndex, grants: Grants, access: ReadonlyMap<number, FolderAccess>, state: TreeState): TreeRow[] {
  const searching = state.search.trim() !== '';
  const matched = new Set(searching ? index.ids.filter((id) => matchesName(index.nodes.get(id)?.name ?? '', state.search)) : []);
  const reaches = withAncestors(index, searching ? matched : state.touched);
  const walk: Walk = { index, grants, access, state, searching, matched, reaches };
  return index.roots.flatMap((root) => rowOf(walk, root));
}

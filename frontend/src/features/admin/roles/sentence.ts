import { language, plural, t } from '../../../i18n';
import { joinList } from '../../../i18n/list';
import { fill } from '../../dashboards/drill';
import type { FolderIndex, FolderNode } from './folderIndex';
import { accessMap, accessOf, normalized, type Grants } from './grants';
import type { RoleDatabaseView } from './useRoleData';

/** What a role lets its holders do, in three parts; an empty part is one they cannot. */
export interface Sentence {
  views: string;
  builds: string;
  browses: string;
}

export function quoted(name: string): string {
  return fill(t('roles.quoted'), { name });
}

export function quotedList(names: readonly string[]): string {
  return joinList(names.map(quoted));
}

/** A project is named as one, so "المبيعات" the folder and "المبيعات" the project read apart. */
function placeName(node: FolderNode): string {
  return node.parent === null ? fill(t('roles.project_named'), { name: quoted(node.name) }) : quoted(node.name);
}

function viewPart(nodes: readonly FolderNode[]): string {
  const [first, second, third] = nodes;
  if (first === undefined) {
    return '';
  }
  if (second === undefined) {
    return fill(t(first.under > 0 ? 'roles.say.view_one_all' : 'roles.say.view_one'), { place: placeName(first) });
  }
  if (third === undefined) {
    return fill(t('roles.say.view_two'), { names: quotedList([first.name, second.name]) });
  }
  return plural('roles.say.view_many', nodes.length, String(nodes.length));
}

function buildPart(nodes: readonly FolderNode[]): string {
  const [first, second, third] = nodes;
  if (first === undefined) {
    return '';
  }
  if (second === undefined) {
    return fill(t(first.under > 0 ? 'roles.say.build_one_all' : 'roles.say.build_one'), { place: placeName(first) });
  }
  if (third === undefined) {
    return fill(t('roles.say.build_two'), { names: quotedList([first.name, second.name]) });
  }
  return plural('roles.say.build_many', nodes.length, String(nodes.length));
}

function browsePart(databases: readonly RoleDatabaseView[]): string {
  if (databases.length === 0) {
    return '';
  }
  if (databases.length > 2) {
    return plural('roles.say.browse_many', databases.length, String(databases.length));
  }
  const key = databases.length === 1 ? 'roles.say.browse_one' : 'roles.say.browse_two';
  return fill(t(key), { names: quotedList(databases.map((database) => database.name)) });
}

/** The databases used, with what is held back there: said of them all, or of some, which are then named again. */
function usesPart(databases: readonly RoleDatabaseView[], limited: readonly string[]): string {
  const uses = browsePart(databases);
  if (limited.length === 0) return uses;
  if (limited.length === databases.length) return `${uses} ${t('roles.no_sql')}`;
  const names = limited.length > 2 ? String(limited.length) : quotedList(limited);
  return `${uses}${t('list.comma')} ${fill(t('roles.no_sql_on'), { names })}`;
}

function databasePart(databases: readonly RoleDatabaseView[], grants: Grants): string {
  const regular: RoleDatabaseView[] = [];
  const limited: string[] = [];
  const selected: string[] = [];
  const suspended: string[] = [];
  for (const db of databases) {
    if (!grants.databases.has(db.id)) continue;
    if (db.field_suspended) suspended.push(db.name);
    else if (grants.scopes?.get(db.id) === 'selected') selected.push(db.name);
    else {
      regular.push(db);
      if (grants.builderOnly.has(db.id)) limited.push(db.name);
    }
  }
  const parts = [usesPart(regular, limited)];
  if (selected.length) parts.push(fill(t('fieldLabels.selectedOn'), { names: quotedList(selected) }));
  if (suspended.length) parts.push(fill(t('fieldLabels.suspendedOn'), { names: quotedList(suspended) }));
  return parts.filter(Boolean).join(t('roles.say.joiner'));
}

/** The highest granted folders are what is viewed; the granted builds are where one builds. */
export function sentenceOf(index: FolderIndex, databases: readonly RoleDatabaseView[], grants: Grants): Sentence {
  const kept = normalized(index, grants);
  const access = accessMap(index, kept.folders);
  const granted = index.ids.flatMap((id) => (kept.folders.has(id) ? (index.nodes.get(id) ?? []) : []));
  return {
    views: viewPart(granted.filter((node) => accessOf(access, node.id).above === 'no')),
    builds: buildPart(granted.filter((node) => kept.folders.get(node.id) === 'build')),
    browses: databasePart(databases, kept),
  };
}

/** A part that stands alone starts with a capital, which has no place in the middle of a sentence. */
const inside = (part: string) => part.charAt(0).toLocaleLowerCase(language.code) + part.slice(1);

/** The sentence as one line, for a list row and under a role select: a folder both viewed and built is named once. */
export function oneLine(index: FolderIndex, databases: readonly RoleDatabaseView[], grants: Grants): string {
  const kept = normalized(index, grants);
  const sentence = sentenceOf(index, databases, kept);
  const [only] = kept.folders.size === 1 ? [...kept.folders] : [];
  const both = only?.[1] === 'build' ? index.nodes.get(only[0]) : undefined;
  const parts =
    both === undefined
      ? [sentence.views, sentence.builds, sentence.browses]
      : [fill(t(both.under > 0 ? 'roles.say.both_all' : 'roles.say.both'), { place: placeName(both) }), sentence.browses];
  const said = parts.filter((part) => part !== '');
  return said.length === 0 ? t('roles.say.nothing') : said.map((part, index) => (index === 0 ? part : inside(part))).join(t('roles.say.joiner'));
}

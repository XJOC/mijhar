import { Fragment } from 'react';

import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import type { FolderNode } from '../roles/folderIndex';
import { quoted } from '../roles/sentence';
import type { Why } from './personAccess';
import { ExtraTag, LevelWord, RoleTag, RowAction } from './Tags';

/** The folder's place, with the folder that gives the access underlined in the accent. */
function Path({ path, via }: { path: readonly FolderNode[]; via: number | null }) {
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-control">
      {path.map((node, at) => {
        const last = at === path.length - 1;
        return (
          <Fragment key={node.id}>
            {at > 0 && (
              <span aria-hidden="true" className="text-muted">
                /
              </span>
            )}
            <span className={`${last ? 'font-semibold' : 'text-muted'} ${node.id === via ? 'text-ink underline decoration-accent decoration-2 underline-offset-5' : ''}`}>{node.name}</span>
          </Fragment>
        );
      })}
    </p>
  );
}

function sentence(why: Why, via: FolderNode | undefined, roleName: string): string {
  const here = why.path[why.path.length - 1];
  const where = via === undefined || via.id === here?.id ? t('person.where_here') : fill(t('person.where_above'), { name: quoted(via.name) });
  return why.fromRole ? fill(t('person.why_role'), { name: quoted(roleName), where }) : fill(t('person.why_extra'), { where });
}

interface ReasonProps {
  why: Why;
  roleName: string;
  busy: boolean;
  onAdd: (id: number, name: string) => void;
}

function Reason({ why, roleName, busy, onAdd }: ReasonProps) {
  const folder = why.path[why.path.length - 1];
  const add = folder !== undefined && (
    <RowAction label={fill(t('person.add_one_name'), { name: folder.name })} disabled={busy} onClick={() => onAdd(folder.id, folder.name)}>
      {t('person.add_one')}
    </RowAction>
  );
  if (why.via !== null) {
    return (
      <>
        <LevelWord level={why.level} />
        {why.fromRole ? <RoleTag /> : <ExtraTag />}
        <span>{sentence(why, why.path.find((node) => node.id === why.via), roleName)}</span>
      </>
    );
  }
  return (
    <>
      {why.namedOnly ? <LevelWord level="no" /> : <span className="text-label text-muted">{t('person.not_seen')}</span>}
      <span>{t(why.namedOnly ? 'person.why_path' : 'person.why_not')}</span>
      {add}
    </>
  );
}

/** The answers to "why do they see this folder". */
export function WhyList({ whys, ...reason }: { whys: readonly Why[] } & Omit<ReasonProps, 'why'>) {
  return (
    <ul>
      {whys.map((why) => (
        <li key={why.path[why.path.length - 1]?.id} className="border-t border-grid px-3.5 py-3 first:border-t-0">
          <Path path={why.path} via={why.via} />
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-label text-ink-2">
            <Reason why={why} {...reason} />
          </div>
        </li>
      ))}
    </ul>
  );
}

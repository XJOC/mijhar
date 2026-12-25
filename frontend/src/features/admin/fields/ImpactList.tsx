import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';

import { isMessageKey, plural, t } from '../../../i18n';
import type { LabelIndex } from '../../builder/labels';
import { formatNumber } from '../../dashboards/charts/format';
import { quotedList } from '../roles/sentence';
import type { Decision, Draft, ImpactItem, Role, Settings } from './api';
import { ColumnNames } from './ColumnNames';
import { columnCount, grows, unchanged } from './decisions';
import { groupImpact, type Channel, type Content, type RoleImpact } from './impactGroups';
import { tableName } from './names';

function label(value: string) {
  const key = `fieldImpact.${value}`;
  return isMessageKey(key) ? t(key) : t('fieldImpact.unknown');
}

function effectStyle(effect: string) {
  if (effect === 'gain') return 'text-up';
  if (effect === 'keep') return 'text-ink-2';
  return 'text-down';
}

const SUMMARY = 'inline-flex min-h-control max-w-full cursor-pointer items-center text-accent-text hover:underline';

function Scope({ grant, names }: { grant: Role | Decision; names: LabelIndex }) {
  if (grant.mode === 'none') return t('fieldRoles.none');
  if (grant.mode === 'all') {
    if (typeof grant.builder_only !== 'boolean') return t('fieldImpact.unknown');
    return t(grant.builder_only ? 'fieldRoles.builder' : 'fieldRoles.withSql');
  }
  const tables = grant.tables;
  if (!tables?.length) return t('fieldImpact.selected');
  return (
    <details>
      <summary className={SUMMARY}>{t('fieldImpact.selected')} ({formatNumber(columnCount(tables))})</summary>
      {tables.map(table => (
        <p key={table.name}><bdi className="font-medium">{tableName(names, table.name)}</bdi> · <ColumnNames names={names} table={table} /></p>
      ))}
    </details>
  );
}

/** A label and what it says, side by side on a computer and one over the other on a phone. */
function Line({ label: words, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid items-baseline gap-x-4 phone:grid-cols-[9rem_minmax(0,1fr)]">
      <dt className="text-muted">{words}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

interface RoleGroupProps {
  impact: RoleImpact;
  role: Role | undefined;
  name: string;
  decision: Decision | undefined;
  state: Settings['state'];
  names: LabelIndex;
}

function RoleAccess({ role, decision, state, names }: Pick<RoleGroupProps, 'decision' | 'state' | 'names'> & { role: Role }) {
  if (unchanged(role, decision) && state !== 'suspended') {
    return <Line label={t('fieldImpact.retained')}><Scope grant={role} names={names} /></Line>;
  }
  return (
    <>
      <Line label={t(state === 'suspended' ? 'fieldImpact.suspended' : 'fieldImpact.before')}><Scope grant={role} names={names} /></Line>
      <Line label={t('fieldImpact.after')}><span className="font-medium"><Scope grant={decision ?? role} names={names} /></span></Line>
    </>
  );
}

/** More names than these stand two to a line, and what is gained is counted. */
const FEW = 6;

/** What the role loses, always by name. What it gains or keeps is counted once it is long, and named when that is opened. */
function Contents({ contents, effect }: { contents: Content[]; effect: string }) {
  const same = contents.filter((item) => item.effect === effect);
  if (same.length === 0) return null;
  const list = (
    <ul className={same.length > FEW ? 'gap-x-6 phone:columns-2' : ''}>
      {same.map((item) => (
        <li key={`${item.kind}-${String(item.id)}`} className="break-inside-avoid">{label(item.kind)} <bdi className="font-medium">{item.title}</bdi></li>
      ))}
    </ul>
  );
  const folded = effect === 'keep' || (effect === 'gain' && same.length > FEW);
  return (
    <Line label={label(effect)}>
      {folded ? <details><summary className={SUMMARY}>{plural('fieldImpact.items', same.length, formatNumber(same.length))}</summary>{list}</details> : list}
    </Line>
  );
}

type Verdict = 'reduced' | 'contentLoss' | 'more' | 'unchanged' | 'returns';

/**
 * What becomes of the role in two words. The server says whether a role loses, and of each thing it held whether it
 * stays: for the admin's, for which nothing is chosen, it says only the second.
 */
function verdictOf({ impact: { role: item, contents }, role, decision, state }: Pick<RoleGroupProps, 'impact' | 'role' | 'decision' | 'state'>): Verdict {
  const has = (wanted: string) => contents.some(({ effect }) => effect === wanted);
  const wider = role !== undefined && grows(role, decision);
  if (state === 'suspended' && role?.mode !== 'none') {
    // Nobody sees the database now, so to the server all of them gain. A role is held against what it had before.
    if (wider) return 'more';
    return !role || unchanged(role, decision) || (role.mode === 'selected' && decision?.mode === 'selected') ? 'returns' : 'reduced';
  }
  if (item?.effect === 'hide' || has('hide')) return role && !wider && !unchanged(role, decision) ? 'reduced' : 'contentLoss';
  return wider || has('gain') ? 'more' : 'unchanged';
}

function RoleGroup(props: RoleGroupProps) {
  const { impact: { role: item, contents }, role, name, decision, state, names } = props;
  const people = item?.count ?? role?.users;
  const verdict = verdictOf(props);
  const lot = { more: 'gain', unchanged: 'keep', returns: 'keep', reduced: 'hide', contentLoss: 'hide' }[verdict];
  return (
    <li className="grid gap-1.5 px-5 py-3.5 max-phone:px-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="text-body font-semibold">
          <bdi>{name}</bdi>
          {people !== undefined && <span className="ms-2 text-label font-normal text-muted">{plural('roles.people', people, String(people))}</span>}
        </h3>
        <strong className={`font-medium ${effectStyle(lot)}`}>{label(verdict)}</strong>
      </div>
      <dl className="grid gap-1">
        {role && <RoleAccess role={role} decision={decision} state={state} names={names} />}
        {['hide', 'gain', 'keep'].map((effect) => <Contents key={effect} contents={contents} effect={effect} />)}
      </dl>
    </li>
  );
}

/** The roles something happens to, who loses first. Those nothing happens to are named in one line, which opens on the same rows. */
function Roles({ groups }: { groups: RoleGroupProps[] }) {
  const still = groups.filter((group) => verdictOf(group) === 'unchanged' && (!group.role || unchanged(group.role, group.decision)));
  const moved = groups.filter((group) => !still.includes(group));
  const loses = (group: RoleGroupProps) => Number(['reduced', 'contentLoss'].includes(verdictOf(group)));
  moved.sort((a, b) => loses(b) - loses(a));
  return (
    <section className="divide-y divide-grid rounded-sheet bg-panel">
      {moved.length > 0 && <ol className="divide-y divide-grid">{moved.map((group) => <RoleGroup key={group.impact.roleId} {...group} />)}</ol>}
      {still.length > 0 && (
        <details>
          <summary className="flex min-h-control cursor-pointer flex-wrap items-baseline gap-x-2 px-5 py-3 text-ink-2 hover:bg-panel-2 focus-visible:-outline-offset-2 max-phone:px-4">
            <span className="text-muted">{t('fieldImpact.still')}</span>
            <span>{quotedList(still.map(({ name }) => name))}</span>
          </summary>
          <ol className="divide-y divide-grid border-t border-grid">{still.map((group) => <RoleGroup key={group.impact.roleId} {...group} />)}</ol>
        </details>
      )}
    </section>
  );
}

/** What it is, how many, and whose when it belongs to a role. */
function ChannelWords({ channel: { kind, count, role_id: roleId }, nameOf }: { channel: Channel; nameOf: (roleId: number) => string }) {
  return (
    <>
      {label(kind)}
      {count > 1 && ` (${formatNumber(count)})`}
      {roleId !== null && <> · <bdi>{nameOf(roleId)}</bdi></>}
    </>
  );
}

/** What stops or is revoked, always by name, and what stays, only counted. */
function Channels({ channels, nameOf }: { channels: Channel[]; nameOf: (roleId: number) => string }) {
  const key = (item: Channel) => [item.kind, item.effect, item.role_id].join();
  const lost = channels.filter((item) => item.effect !== 'keep');
  const kept = channels.filter((item) => item.effect === 'keep');
  return (
    <section className="rounded-sheet bg-panel px-5 py-3.5 max-phone:px-4">
      {lost.length > 0 && (
        <>
          <h3 className="text-body font-semibold">{t('fieldImpact.channels_title')}</h3>
          <ul className="divide-y divide-grid">
            {lost.map((item) => (
              <li key={key(item)} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
                <span className="min-w-0 flex-1">
                  <ChannelWords channel={item} nameOf={nameOf} />
                  {item.names.size > 0 && <span className="font-medium"> {quotedList([...item.names])}</span>}
                </span>
                <strong className={`font-medium ${effectStyle(item.effect)}`}>{label(item.effect)}</strong>
              </li>
            ))}
          </ul>
        </>
      )}
      {kept.length > 0 && (
        <p className="text-muted">
          {t('fieldImpact.channels_kept')}{' '}
          {kept.map((item, index) => <span key={key(item)}>{index > 0 && `${t('list.comma')} `}<ChannelWords channel={item} nameOf={nameOf} /></span>)}
        </p>
      )}
    </section>
  );
}

interface ImpactListProps {
  items: readonly ImpactItem[];
  settings: Settings;
  draft: Draft;
  /** The settings list every role but the admin's, which the impact counts too. */
  adminRole: number | undefined;
  /** The names an admin wrote for tables and columns. */
  names: LabelIndex;
}

/** What the change does, role by role and then to what is sent and linked. */
export function ImpactList({ items, settings, draft, adminRole, names }: ImpactListProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  const roles = new Map(settings.roles.map(role => [role.id, role]));
  const decisions = new Map(draft.roles.map(decision => [decision.role_id, decision]));
  const { roles: groups, channels } = useMemo(() => groupImpact(items), [items]);
  const nameOf = (id: number) => roles.get(id)?.name ?? t(id === adminRole ? 'role.admin' : 'fieldImpact.otherRole');
  return (
    <div className="grid min-w-0 gap-3 text-control">
      <h2 ref={heading} tabIndex={-1} className="scroll-mt-20 outline-none max-phone:scroll-mt-16 max-[320px]:scroll-mt-28">
        <span className="text-title font-semibold">{t('fieldImpact.title')}</span>
      </h2>
      {items.length === 0 && <p className="font-medium">{t('fieldImpact.empty')}</p>}
      {groups.length > 0 && (
        <Roles groups={groups.map((impact) => ({
          impact, state: settings.state, names, role: roles.get(impact.roleId), decision: decisions.get(impact.roleId),
          name: impact.role?.title ?? nameOf(impact.roleId),
        }))} />
      )}
      {/* Why a whole board goes, under the names of those it goes for. */}
      {groups.length > 0 && <p className="max-w-[78ch] text-ink-2 text-pretty">{t('fieldImpact.warning')} {t('fieldImpact.dependencies')}</p>}
      {channels.length > 0 && <Channels channels={channels} nameOf={nameOf} />}
    </div>
  );
}

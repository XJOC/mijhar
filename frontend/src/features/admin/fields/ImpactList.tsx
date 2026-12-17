import { useLayoutEffect, useRef } from 'react';

import { isMessageKey, t } from '../../../i18n';
import { formatNumber } from '../../dashboards/charts/format';
import { fill } from '../../dashboards/drill';
import type { Decision, Draft, ImpactItem, Preview, Role, Settings } from './api';

function label(value: string) {
  const key = `fieldImpact.${value}`;
  return isMessageKey(key) ? t(key) : t('fieldImpact.unknown');
}

function effectStyle(effect: string) {
  if (effect === 'gain') return 'text-up';
  if (effect === 'keep') return 'font-medium text-ink-2';
  return 'text-down';
}

function Scope({ grant }: { grant: Role | Decision }) {
  if (grant.mode === 'none') return t('fieldRoles.none');
  if (grant.mode === 'all') {
    if (typeof grant.builder_only !== 'boolean') return t('fieldImpact.unknown');
    return t(grant.builder_only ? 'fieldRoles.builder' : 'fieldRoles.withSql');
  }
  const tables = grant.tables;
  if (!tables?.length) return t('fieldImpact.selected');
  const count = tables.reduce((sum, table) => sum + table.columns.length, 0);
  return (
    <details>
      <summary className="min-h-11 cursor-pointer py-2 text-accent-text">
        {t('fieldImpact.selected')} ({formatNumber(count)})
      </summary>
      {tables.map(table => (
        <p key={table.name}><bdi className="font-medium">{table.name}</bdi> · <bdi>{table.columns.join(', ')}</bdi></p>
      ))}
    </details>
  );
}

type RoleProps = { role: Role; decision?: Decision; state: Settings['state'] };

function unchanged(role: Role, decision?: Decision) {
  return !decision || (role.mode === decision.mode && role.mode !== 'selected' &&
    (role.mode === 'none' || role.builder_only === decision.builder_only));
}

function RoleAccess({ role, decision, state }: RoleProps) {
  if (unchanged(role, decision) && state !== 'suspended') {
    return <div className="grid">{t('fieldImpact.retained')} <Scope grant={role} /></div>;
  }
  return (
    <div className="grid gap-1">
      <div className="grid text-ink-2">
        {t(state === 'suspended' ? 'fieldImpact.suspended' : 'fieldImpact.before')} <Scope grant={role} />
      </div>
      <div className="grid font-medium">{t('fieldImpact.after')} <Scope grant={decision ?? role} /></div>
    </div>
  );
}

type RowProps = { item: ImpactItem; role?: Role; decision?: Decision; state: Settings['state'] };

function ImpactRow({ item, role, decision, state }: RowProps) {
  const people = ['role', 'dashboard', 'question', 'placement', 'filter'].includes(item.kind);
  const count = fill(t(people ? 'fieldImpact.people' : 'fieldImpact.count'), { count: formatNumber(item.count) });
  let effect = item.effect;
  if (item.kind === 'role' && effect === 'hide') {
    effect = role && unchanged(role, decision) ? 'contentLoss' : 'reduced';
  }
  if (item.kind === 'role' && effect === 'keep') effect = 'unchanged';
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
      <div className="min-w-0">
        <p className="font-medium">{label(item.kind)} <bdi>{item.title}</bdi></p>
        <p className="text-ink-2">
          {item.kind !== 'role' && item.role_id !== null && <><bdi>{role?.name ?? t('fieldImpact.otherRole')}</bdi> · </>}
          {count}
        </p>
      </div>
      <strong className={effectStyle(item.effect)}>{label(effect)}</strong>
      {item.kind === 'role' && role && (
        <div className="min-w-0 basis-full">
          <RoleAccess role={role} decision={decision} state={state} />
        </div>
      )}
    </li>
  );
}

type Props = { impact: Preview['impact']; settings: Settings; draft: Draft; offset: number };

export function ImpactList({ impact, settings, draft, offset }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
  }, [offset]);
  // On entry read the warning first. Later pages start at their new range.
  const target = {
    ref: heading,
    tabIndex: -1,
    className: 'scroll-mt-3 font-semibold max-phone:scroll-mt-16 max-[320px]:scroll-mt-28',
  };
  const roles = new Map(settings.roles.map(role => [role.id, role]));
  const decisions = new Map(draft.roles.map(decision => [decision.role_id, decision]));
  const range = fill(t('fieldImpact.range'), {
    start: formatNumber(offset + 1), end: formatNumber(offset + impact.items.length), total: formatNumber(impact.total),
  });
  return (
    <div className="grid min-w-0 gap-3">
      <h2 {...(offset === 0 ? target : { className: 'font-semibold' })}>
        {t('fieldImpact.title')}
      </h2>
      <p>{t('fieldImpact.warning')} {t('fieldImpact.dependencies')}</p>
      <h3 key={offset} {...(offset > 0 ? target : { className: 'font-semibold' })}>
        {impact.total ? range : t('fieldImpact.empty')}
      </h3>
      <ol className="divide-y divide-seam">
        {impact.items.map((item, index) => (
          <ImpactRow key={offset + index} item={item} state={settings.state}
            role={item.role_id === null ? undefined : roles.get(item.role_id)}
            decision={item.kind === 'role' ? decisions.get(item.id) : undefined} />
        ))}
      </ol>
    </div>
  );
}

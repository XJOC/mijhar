import type { ImpactItem } from './api';

/** A dashboard or a question a role stops seeing, starts seeing or keeps. */
export type Content = Pick<ImpactItem, 'kind' | 'id' | 'title' | 'effect'>;

export interface RoleImpact {
  roleId: number;
  /** What becomes of the role itself. The admin's has none: nothing is chosen for it. */
  role: ImpactItem | undefined;
  contents: Content[];
}

/** A link, a report, an alert or the assistant: one line for each kind and lot, with how many. */
export interface Channel extends Pick<ImpactItem, 'kind' | 'effect' | 'role_id' | 'count'> {
  /** What they are called, a link by its board. The assistant's have no names of their own. */
  names: Set<string>;
}

export interface Impact {
  roles: RoleImpact[];
  channels: Channel[];
}

const WHOLE = new Set(['dashboard', 'question']);
/** The server names a board's filters and each of its cards before the board itself, and they share its lot. */
const PART = new Set(['filter', 'placement']);

/** The impact as it is read: by role, then what stops for everyone. */
export function groupImpact(items: readonly ImpactItem[]): Impact {
  const roles = new Map<number, RoleImpact>();
  const channels = new Map<string, Channel>();
  for (const item of items) {
    const { kind, role_id: roleId, effect } = item;
    if (roleId === null || (kind !== 'role' && !WHOLE.has(kind) && !PART.has(kind))) {
      const key = [kind, effect, roleId].join();
      const line = channels.get(key) ?? { kind, effect, role_id: roleId, count: 0, names: new Set<string>() };
      line.count += item.count;
      if (item.title !== '') line.names.add(item.title);
      channels.set(key, line);
      continue;
    }
    const group = roles.get(roleId) ?? { roleId, role: undefined, contents: [] };
    roles.set(roleId, group);
    if (kind === 'role') {
      group.role = item;
      continue;
    }
    const last = group.contents.at(-1);
    if (last && PART.has(last.kind) && last.title === item.title && last.effect === effect) {
      // Said by the thing they are in, which comes after them.
      group.contents.pop();
    }
    group.contents.push(item);
  }
  return { roles: [...roles.values()], channels: [...channels.values()] };
}

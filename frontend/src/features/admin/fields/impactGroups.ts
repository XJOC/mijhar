import type { ImpactItem } from './api';

/** A dashboard or a question a role stops seeing, starts seeing or keeps. */
export type Content = Pick<ImpactItem, 'kind' | 'id' | 'title' | 'effect'>;

export interface RoleImpact {
  roleId: number;
  /** What becomes of the role itself. The admin's has none: nothing is chosen for it. */
  role: ImpactItem | undefined;
  contents: Content[];
}

export interface Impact {
  roles: RoleImpact[];
  /** Links, mail and the assistant: one line for each kind, with how many. */
  channels: ImpactItem[];
}

const WHOLE = new Set(['dashboard', 'question']);
/** The server names a board's filters and each of its cards before the board itself, and they share its lot. */
const PART = new Set(['filter', 'placement']);

/** The impact as it is read: by role, then what stops for everyone. */
export function groupImpact(items: readonly ImpactItem[]): Impact {
  const roles = new Map<number, RoleImpact>();
  const channels = new Map<string, ImpactItem>();
  for (const item of items) {
    const { kind, role_id: roleId, effect } = item;
    if (roleId === null || (kind !== 'role' && !WHOLE.has(kind) && !PART.has(kind))) {
      const key = [kind, effect, roleId].join();
      const same = channels.get(key);
      channels.set(key, same ? { ...same, count: same.count + item.count } : item);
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

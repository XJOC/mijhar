import { ApiError } from '../../api/client';
import { errorMessage } from '../../api/errors';
import type { Tab } from '../../api/types';
import { t, type MessageKey } from '../../i18n';

/** Names are 1 to 60 characters (PROJECT_PLAN.md section 8, Tab). */
export const TAB_NAME_MAX = 60;

export type TabNameProblem = 'empty' | 'too_long' | 'taken';

export const TAB_NAME_MESSAGE: Record<TabNameProblem, MessageKey> = {
  empty: 'tabs.error_empty',
  too_long: 'tabs.error_too_long',
  taken: 'tabs.error_taken',
};

/** What is wrong with a tab name before it is sent; `selfId` is the tab being renamed, so its own name is free. */
export function checkTabName(name: string, tabs: readonly Tab[], selfId: number | null): TabNameProblem | null {
  const trimmed = name.trim();
  if (trimmed === '') {
    return 'empty';
  }
  if ([...trimmed].length > TAB_NAME_MAX) {
    return 'too_long';
  }
  return tabs.some((tab) => tab.id !== selfId && tab.name.trim() === trimmed) ? 'taken' : null;
}

/** The name a new tab starts with: the first of "تبويب جديد", "تبويب جديد 2", ... that no tab has. */
export function newTabName(tabs: readonly Tab[]): string {
  const base = t('tabs.new_name');
  const names = new Set(tabs.map((tab) => tab.name));
  let name = base;
  for (let count = 2; names.has(name); count += 1) {
    name = `${base} ${String(count)}`;
  }
  return name;
}

export interface TabRequest {
  method: 'POST' | 'PUT' | 'DELETE';
  path: string;
  body?: { name: string; position?: number; first_name?: string };
}

/** Every tab operation as the request that performs it (PROJECT_PLAN.md section 8, Tab); each one is a single transaction on the server. */
export const tabRequests = {
  /** On a dashboard that has tabs: the new tab goes last. */
  add: (dashboardId: number, name: string): TabRequest => ({
    method: 'POST',
    path: `/admin/dashboards/${String(dashboardId)}/tabs`,
    body: { name: name.trim() },
  }),
  /** On a dashboard without tabs: two tabs are made, and every card moves into the first. */
  split: (dashboardId: number, name: string, firstName: string): TabRequest => ({
    method: 'POST',
    path: `/admin/dashboards/${String(dashboardId)}/tabs`,
    body: { name: name.trim(), first_name: firstName.trim() },
  }),
  /** `index` is where the tab stands now, so renaming does not move it. */
  rename: (tab: Tab, index: number, name: string): TabRequest => ({
    method: 'PUT',
    path: `/admin/tabs/${String(tab.id)}`,
    body: { name: name.trim(), position: index },
  }),
  reorder: (tab: Tab, index: number): TabRequest => ({
    method: 'PUT',
    path: `/admin/tabs/${String(tab.id)}`,
    body: { name: tab.name, position: index },
  }),
  /** With `moveTo` its cards join the end of that tab; without it they are deleted with it. */
  remove: (tabId: number, moveTo: number | null): TabRequest => ({
    method: 'DELETE',
    path: `/admin/tabs/${String(tabId)}${moveTo === null ? '' : `?move_to=${String(moveTo)}`}`,
  }),
};

/** The place a tab takes when moved one step; null at either end. */
export function shiftIndex(tabs: readonly Tab[], tabId: number, step: -1 | 1): number | null {
  const index = tabs.findIndex((tab) => tab.id === tabId);
  const target = index + step;
  return index === -1 || target < 0 || target >= tabs.length ? null : target;
}

/** A dragged tab takes the place of the tab it is dropped on; null when dropped on itself. */
export function reorderIndex(tabs: readonly Tab[], draggedId: number, targetId: number): number | null {
  const target = tabs.findIndex((tab) => tab.id === targetId);
  return draggedId === targetId || target === -1 ? null : target;
}

/** Where a failed request came from: a name (add, rename, split, reorder) or the choice of target when deleting. */
export type TabErrorContext = 'name' | 'target';

/**
 * The form's own sentence for each code of the contract: `conflict`,
 * `invalid_input` and `not_found` mean something specific here, so the shared
 * sentences ("القيمة مستعملة في عنصر آخر") would not say what to do.
 */
export function tabErrorMessage(error: unknown, context: TabErrorContext): string {
  if (error instanceof ApiError) {
    if (error.code === 'conflict') {
      return t('tabs.error_taken');
    }
    if (error.code === 'not_found') {
      return t('tabs.error_gone');
    }
    if (error.code === 'invalid_input') {
      return context === 'name' ? t('tabs.error_name_invalid') : t('tabs.error_target_invalid');
    }
  }
  return errorMessage(error);
}

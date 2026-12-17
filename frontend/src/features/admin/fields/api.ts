import { apiGet, apiPost, apiSend } from '../../../api/client';
import type { Choice, Draft, Preview, Settings, TableInput } from './types';

export type {
  Choice, Decision, Draft, FieldState, ImpactItem, Mode, Preview, Role, Settings, TableInput,
} from './types';

function fields(id: number): string {
  return `/admin/projects/${String(id)}/fields`;
}

export function readSettings(id: number, roleId?: number, signal?: AbortSignal): Promise<Settings> {
  const query = roleId === undefined ? '' : `?role_id=${String(roleId)}`;
  return apiGet<Settings>(fields(id) + query, signal);
}

export async function readCatalog(id: number, signal?: AbortSignal): Promise<Choice[]> {
  const catalog = await apiGet<{ tables: Choice[] }>(`${fields(id)}/catalog`, signal);
  return catalog.tables;
}

export function previewFields(id: number, draft: Draft, next?: string): Promise<Preview> {
  return apiPost<Preview>(`${fields(id)}/preview`, { ...draft, next });
}

type Receipt = { revision: number };

async function save(method: 'PUT' | 'POST', path: string, body: unknown): Promise<Receipt> {
  const receipt = await apiSend<Receipt>(method, path, body);
  if (receipt === null || !Number.isSafeInteger(receipt.revision)) {
    throw new Error('Invalid field revision receipt');
  }
  return receipt;
}

export function confirmFields(id: number, draft: Draft, review: string): Promise<Receipt> {
  return save('PUT', fields(id), { ...draft, review, confirm_losses: true });
}

export function revokeFields(
  id: number,
  revision: number,
  roleId: number,
  remove: 'all' | TableInput[],
): Promise<Receipt> {
  return save('POST', `${fields(id)}/revoke`, { revision, role_id: roleId, remove });
}

export function suspendFields(id: number, revision: number): Promise<Receipt> {
  return save('POST', `${fields(id)}/suspend`, { revision });
}

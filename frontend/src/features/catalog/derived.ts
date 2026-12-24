import type { QueryClient } from '@tanstack/react-query';

import type { Model, ModelField, ModelStep, NewDerived } from '../../api/catalogTypes';
import { ApiError } from '../../api/client';
import { isForbidden, isUnauthenticated } from '../../api/errors';
import { accessDenied, currentAccessKey, denyAccess } from '../../api/session';
import type { QueryResult } from '../../api/types';
import type { MessageKey } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { columnKind } from '../builder/columnKind';
import { dateProblem, numberProblem, textProblem } from '../builder/fieldProblems';
import { textLength } from '../builder/validateText';
import { formatCell, isNumericCell } from '../dashboards/charts/format';
import { meaningsFor } from './modelDraft';

export function canSum(field: ModelField) {
  if (!meaningsFor(field.data_type.toLowerCase()).includes(field.meaning)) return false;
  if (field.meaning === 'money') return field.unit === 'riyal' || field.unit === 'halala';
  return field.meaning === 'quantity' && Boolean(field.unit?.trim());
}

export function nameProblem(name: string): MessageKey | null {
  return !name.trim() || textLength(name.trim()) > 500 || /\p{Cc}/u.test(name) ? 'derivedUi.invalidName' : null;
}

export function filterProblem(field: ModelField, value: string): MessageKey | null {
  if (!value.trim()) return 'builder.err.required';
  const problem = textProblem('value', value);
  if (problem || /\p{Cc}/u.test(value)) return problem ?? 'derivedUi.invalidValue';
  switch (columnKind(field.data_type)) {
    case 'number': return numberProblem(value);
    case 'date': return dateProblem(value);
    case 'text': return null;
    case 'other': return 'derivedUi.invalidValue';
  }
}

function byKey(model: Model, key: string) {
  const matches = model.definition.fields.filter((field) => field.key === key);
  return key.trim() && matches.length === 1 ? matches[0] : undefined;
}

// Resolve only the references this question uses. A missing sum must never invalidate a separate row count.
export function readStep(model: Model, step: ModelStep) {
  if (!model.active || model.revision < 1) return null;
  const field = step.field === undefined ? undefined : byKey(model, step.field);
  if (step.operation === 'sum') {
    if (!field || !canSum(field)) return null;
  } else if (step.operation !== 'count' || step.field !== undefined) {
    return null;
  }

  const filter = step.filter_field === undefined ? undefined : byKey(model, step.filter_field);
  if (step.filter_field !== undefined || step.filter_value !== undefined) {
    if (!filter || step.filter_value === undefined || filterProblem(filter, step.filter_value)) return null;
  }
  return { field, filter };
}

export function newDerived(model: Model, folderId: number, name: string, step: ModelStep): NewDerived | null {
  if (nameProblem(name) || !readStep(model, step)) return null;
  return { model_id: model.id, revision: model.revision, folder_id: folderId, name: name.trim(), step };
}

export function unavailable(error: unknown) {
  return isUnauthenticated(error) || isForbidden(error) || (error instanceof ApiError && error.status === 404);
}

export function conflict(error: unknown) {
  return error instanceof ApiError && error.status === 409;
}

export function resultState(data: QueryResult | undefined, error: unknown, loading: boolean) {
  if (unavailable(error)) return { kind: 'unavailable' } as const;
  if (loading) return { kind: 'loading' } as const;
  if (conflict(error)) return { kind: 'broken' } as const;
  if (error || !data || data.truncated || data.columns.length !== 1 || data.columns[0] !== 'value' || data.rows.length > 1) {
    return { kind: 'error' } as const;
  }
  const value = data.rows[0]?.[0];
  if (!data.rows.length || value === null) return { kind: 'empty' } as const;
  if (data.rows[0]?.length !== 1 || value === undefined || !isNumericCell(value)
    || (typeof value === 'number' && !Number.isFinite(value))) return { kind: 'error' } as const;
  return { kind: 'value', value: formatCell(value) } as const;
}

// A missing source and a revoked grant both return 404. Clear the whole catalog, including its parent.
export async function derivedRequest<T>(client: QueryClient, identity: string, signal: AbortSignal, send: () => Promise<T>) {
  const cache = client.getQueryCache();
  const session = cache.find({ queryKey: ME_QUERY_KEY });
  function check() {
    signal.throwIfAborted();
    if (accessDenied() || currentAccessKey(client) !== identity || cache.find({ queryKey: ME_QUERY_KEY }) !== session) {
      throw new DOMException('Session changed', 'AbortError');
    }
  }
  check();
  const data = await send().catch((error: unknown) => {
    check();
    if (error instanceof ApiError && error.status === 404) denyAccess(client);
    throw error;
  });
  check();
  return data;
}

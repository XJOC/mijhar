import type { QueryClient } from '@tanstack/react-query';

import { accessDenied, currentAccessKey } from '../../api/session';
import type { DashboardFilter, FilterValues, Me } from '../../api/types';
import { ME_QUERY_KEY } from '../auth/useMe';
import { capturePosition } from './boardReturnFocus';
import { readFilterValues } from './filters';

type Mark = { cardId: number; column: string; value: string };
type JumpInput = Mark & {
  client: QueryClient;
  sourceId: number;
  sourceKey: string;
  destinationId: number;
  filters: FilterValues;
  access: string;
};

export type BoardJump = Pick<JumpInput, 'sourceId' | 'sourceKey' | 'destinationId' | 'filters' | 'access'> & {
  token: string;
  userId: number;
  mark: Mark | null;
  position: ReturnType<typeof capturePosition>;
  rejected: boolean;
};

export type BoardEntry = { side: 'source' | 'destination'; jump: BoardJump };
export type Arrival = { entry: BoardEntry; key: string; search: string };
type Visit = { key: string; arrival: Arrival | 'expired' | null };
type Address = { key: string; state: unknown; search: string };

// Keep only the latest trip per client. History must never hold a mark, title or access key.
const last = new WeakMap<QueryClient, { jump: BoardJump; stop: () => void }>();

export function rejectJump(jump: BoardJump) {
  jump.rejected = true;
  jump.mark = null;
  jump.filters = {};
}

export function rememberBoardJump(input: JumpInput) {
  const { client, cardId, column, value, sourceId, sourceKey, destinationId, filters, access } = input;
  const cache = client.getQueryCache();
  const session = cache.find({ queryKey: ME_QUERY_KEY });
  const user = client.getQueryData<Me>(ME_QUERY_KEY);
  if (!session || !user?.access_revision || accessDenied() || currentAccessKey(client) !== access) {
    throw new Error('Expired board link');
  }
  last.get(client)?.stop();
  const token = crypto.getRandomValues(new Uint32Array(4)).join('-');
  const jump: BoardJump = {
    token, userId: user.id, access, sourceId, sourceKey, destinationId, filters,
    mark: { cardId, column, value }, position: capturePosition(cardId), rejected: false,
  };
  const stop = cache.subscribe((event) => {
    if (event.query !== session) return;
    if (event.type === 'removed' || client.getQueryData<Me>(ME_QUERY_KEY)?.id !== jump.userId) {
      rejectJump(jump);
      last.delete(client);
      stop();
    } else if (currentAccessKey(client) !== access) {
      // An A → B → A change cannot revive either the mark or the destination.
      rejectJump(jump);
    }
  });
  last.set(client, { jump, stop });
  return { boardJump: token };
}

export function boardEntry(client: QueryClient, id: number, key: string, state: unknown): BoardEntry | 'expired' | null {
  const jump = last.get(client)?.jump;
  if (jump && id === jump.sourceId && key === jump.sourceKey) return { side: 'source', jump };
  if (!state || typeof state !== 'object' || !('boardJump' in state)) return null;
  if (!jump || state.boardJump !== jump.token || id !== jump.destinationId) return 'expired';
  return { side: 'destination', jump };
}

function explicitValuesMatch(params: URLSearchParams, filters: FilterValues) {
  return Object.entries(filters).every(([key, sent]) => {
    const explicit = params.getAll(key);
    return sent.length > 0 && sent.length === explicit.length && sent.every((value, index) => value === explicit[index]);
  });
}

/** Local edits stay under review. Only a replace keeps the one-step trip back to the source. */
export function boardVisit(client: QueryClient, id: number, address: Address, replace: boolean, previous?: Visit): Visit {
  const { key, state, search } = address;
  const entry = boardEntry(client, id, key, state);
  if (entry === 'expired') return { key, arrival: entry };
  if (entry) return { key, arrival: { entry, key, search } };
  const prior = previous?.arrival;
  if (!prior || prior === 'expired' || prior.entry.side !== 'destination' || prior.entry.jump.destinationId !== id) {
    return { key, arrival: null };
  }
  if (!replace || previous.key !== prior.key) return { key, arrival: prior };
  // A linked list can add its default to the address. If it instead removes an
  // override, check that new address before rendering any more cards.
  const kept = explicitValuesMatch(new URLSearchParams(search), prior.entry.jump.filters);
  return { key, arrival: { entry: prior.entry, key, search: kept ? prior.search : search } };
}

/** A changed definition must not turn a rejected override into a default or an unfiltered run. */
export function matchesOverrides(fields: readonly DashboardFilter[], search: string, filters: FilterValues) {
  const params = new URLSearchParams(search);
  if (!Object.keys(filters).length || [...params.keys()].some((key) => !Object.hasOwn(filters, key))) return false;
  if (!explicitValuesMatch(params, filters)) return false;
  const applied = readFilterValues(fields, params);
  return Object.entries(filters).every(([key, sent]) => {
    const values = applied[key];
    return sent.length === values?.length && sent.every((value, index) => value === values[index]);
  });
}

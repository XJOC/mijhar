import type { QueryClient } from '@tanstack/react-query';

import { ApiError, apiGet } from '../../api/client';
import { isUnauthenticated } from '../../api/errors';
import { accessKey, handleDirectAccessError } from '../../api/session';
import type { DashboardView, Me } from '../../api/types';
import { ME_QUERY_KEY } from '../auth/useMe';
import { linksFor } from './boardJump';
import { forgetBoard, forgetBoardNames, watchBoardLink } from './boardJumpAccess';
import { matchesOverrides, rejectJump, type Arrival, type BoardEntry, type BoardJump } from './boardReturn';
import { dashboardQueryKey, peekDashboard, readDashboard } from './useDashboard';

type VisitWatch = NonNullable<ReturnType<typeof watchBoardLink>>;
type Result = { kind: 'ready'; board: DashboardView } | { kind: 'unavailable' | 'cancelled' | 'failed' };

function clearBoards(client: QueryClient, jump: BoardJump) {
  forgetBoard(client, jump.destinationId);
  forgetBoard(client, jump.sourceId);
}

export function discardVisit(client: QueryClient, jump: BoardJump) {
  rejectJump(jump);
  clearBoards(client, jump);
  forgetBoardNames(client);
}

function publishBoard(client: QueryClient, board: DashboardView) {
  // A widget can outlive an evicted definition. Clear even those orphan results before mounting.
  const ids = new Set(board.widgets.map(({ id }) => id));
  client.removeQueries({
    predicate: ({ queryKey: [kind, id] }) => kind === 'widgets' && typeof id === 'number' && ids.has(id),
  });
  client.setQueryData(dashboardQueryKey(board.id), board);
}

function unavailable(error: unknown) {
  return error instanceof ApiError && [403, 404, 410].includes(error.status);
}

function reviewedSource(client: QueryClient, board: DashboardView, jump: BoardJump) {
  if (!jump.rejected && jump.mark) {
    const link = linksFor(board.id, board.widgets).get(jump.mark.cardId);
    if (link?.dashboard_id === jump.destinationId && link.column === jump.mark.column) return board;
    // A reader can press Back before a revoked destination is detected by the next peek.
    rejectJump(jump);
    forgetBoardNames(client);
  }
  const widgets = board.widgets.map((card) => {
    if (card.visual_config.board_link?.dashboard_id !== jump.destinationId) return card;
    const visual = { ...card.visual_config };
    delete visual.board_link;
    return { ...card, visual_config: visual };
  });
  return { ...board, widgets };
}

export async function checkVisit(
  client: QueryClient, entry: BoardEntry, search: string, watch: VisitWatch, refresh: boolean,
): Promise<Result> {
  const { side, jump } = entry;
  const { signal, access } = watch;
  const destination = side === 'destination';
  const id = destination ? jump.destinationId : jump.sourceId;
  let checkingSession = true;
  try {
    if (signal.aborted) return { kind: 'cancelled' };
    // Checking through the guard's query would hide and restart this route on every check.
    const user = await apiGet<Me>('/auth/me', signal);
    if (signal.aborted) return { kind: 'cancelled' };
    if (!user.access_revision) return { kind: 'failed' };
    if (accessKey(user) !== access) {
      client.setQueryData(ME_QUERY_KEY, user);
      return { kind: 'cancelled' };
    }
    if (user.id !== jump.userId || (destination && (jump.rejected || access !== jump.access))) {
      return { kind: 'unavailable' };
    }
    checkingSession = false;
    const board = await (refresh ? peekDashboard : readDashboard)(id, signal);
    if (signal.aborted) return { kind: 'cancelled' };
    if (board.id !== id || (destination && !matchesOverrides(board.filters, search, jump.filters))) {
      return { kind: 'unavailable' };
    }
    return { kind: 'ready', board: destination ? board : reviewedSource(client, board, jump) };
  } catch (error) {
    if (signal.aborted) return { kind: 'cancelled' };
    if (checkingSession || isUnauthenticated(error)) {
      handleDirectAccessError(client, access, error);
      return { kind: 'failed' };
    }
    return { kind: unavailable(error) ? 'unavailable' : 'failed' };
  }
}

export type ReviewState = 'checking' | 'failed' | 'ready';
const REVIEW_MS = 5000;

function watchContent(client: QueryClient, board: DashboardView, deny: () => void) {
  const widgets = new Set(board.widgets.map(({ id }) => id));
  return client.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'error' || !unavailable(event.action.error)) return;
    const [kind, id] = event.query.queryKey;
    if ((kind === 'dashboards' && id === board.id) || (kind === 'widgets' && typeof id === 'number' && widgets.has(id))) {
      deny();
    }
  });
}

export function reviewBoard(
  client: QueryClient, { entry, search }: Arrival, update: (state: ReviewState) => void, leave: () => void,
) {
  const watch = watchBoardLink(client);
  if (!watch) {
    update('failed');
    return;
  }
  const { signal } = watch;
  const { jump, side } = entry;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopContent: (() => void) | undefined;
  const cover = () => update('checking');
  function stop() {
    signal.removeEventListener('abort', cover);
    globalThis.clearTimeout(timer);
    stopContent?.();
    watch?.close();
  }
  function deny() {
    if (signal.aborted) return;
    stop();
    cover();
    discardVisit(client, jump);
    leave();
  }
  async function check(refresh: boolean) {
    if (!watch || signal.aborted) return;
    const result = await checkVisit(client, entry, search, watch, refresh);
    if (signal.aborted || result.kind === 'cancelled') return;
    if (result.kind === 'unavailable') {
      deny();
      return;
    }
    if (result.kind === 'failed') {
      stop();
      update('failed');
      clearBoards(client, jump);
      return;
    }
    if (result.kind === 'ready' && !refresh) {
      publishBoard(client, result.board);
      stopContent = watchContent(client, result.board, deny);
      update('ready');
    }
    if (side === 'destination') timer = globalThis.setTimeout(() => void check(true), REVIEW_MS);
  }
  signal.addEventListener('abort', cover);
  clearBoards(client, jump);
  void check(false);
  return stop;
}

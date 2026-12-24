import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { openBoardLink } from '../../api/boardLink';
import type { DashboardFilter, FilterValues } from '../../api/types';
import type { BoardLinkState } from './BoardLinkAction';
import { boardJumpPath, boardPreview, type BoardPreview } from './boardJump';
import { linkFailure, watchBoardLink } from './boardJumpAccess';
import { rememberBoardJump } from './boardReturn';
import type { PickRequest } from './drillContext';
import { peekDashboard } from './useDashboard';

type MenuSource = {
  dashboardId: number;
  filters: readonly DashboardFilter[];
  applied: FilterValues;
  request: PickRequest;
  onClose: () => void;
};

/** A fresh peek lives only as long as this menu. A retry must preview again before opening. */
function useBoardPreview({ filters, applied, request, onClose }: MenuSource) {
  const client = useQueryClient();
  const { target } = request;
  const [board, setBoard] = useState<BoardLinkState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const session = useRef<ReturnType<typeof watchBoardLink>>(null);
  useLayoutEffect(() => {
    const link = target.link;
    if (!link) return;
    const watch = watchBoardLink(client);
    if (!watch) {
      onClose();
      return;
    }
    session.current = watch;
    const { signal, access } = watch;
    signal.addEventListener('abort', onClose);
    void peekDashboard(link.dashboard_id, signal).then((destination) => {
      if (signal.aborted) return;
      const preview = boardPreview(link, target, applied, filters, destination);
      setBoard(preview ? { kind: 'ready', preview } : { kind: 'invalid' });
    }).catch((error: unknown) => {
      if (!signal.aborted) setBoard({ kind: linkFailure(client, access, link.dashboard_id, error, true) });
    });
    return () => {
      signal.removeEventListener('abort', onClose);
      session.current = null;
      watch.close();
      // The auth guard may hide and later reveal the same mounted subtree.
      setBoard({ kind: 'loading' });
    };
  }, [client, target, filters, applied, onClose, attempt]);

  function retry() {
    setBoard({ kind: 'loading' });
    setAttempt((previous) => previous + 1);
  }
  return { board, setBoard, session, retry };
}

type Jump = {
  client: QueryClient;
  source: { dashboardId: number; applied: FilterValues; request: Pick<PickRequest, 'target' | 'cardId'> };
  sourceKey: string;
  watch: NonNullable<ReturnType<typeof watchBoardLink>>;
  preview: BoardPreview;
};

type Navigate = (path: string, options: { state: ReturnType<typeof rememberBoardJump> }) => void | Promise<void>;

export async function followBoardLink({ client, source, sourceKey, watch, preview }: Jump, navigate: Navigate) {
  const { signal, access } = watch;
  const { target: { column, value }, cardId } = source.request;
  if (signal.aborted) return;
  const reply = await openBoardLink(cardId, { column, value, filters: source.applied }, signal);
  if (signal.aborted) return;
  const path = boardJumpPath(preview, reply);
  if (!path) return 'invalid';
  const state = rememberBoardJump({
    client, sourceId: source.dashboardId, sourceKey, destinationId: preview.id,
    cardId, column, value, filters: reply.filters, access,
  });
  await navigate(path, { state });
}

export function useBoardLink(source: MenuSource) {
  const { board, setBoard, session, retry } = useBoardPreview(source);
  const client = useQueryClient();
  const navigate = useNavigate();
  const { key } = useLocation();
  const sending = useRef(false);

  async function chooseBoard() {
    if (board.kind === 'failed') {
      retry();
      return;
    }
    const watch = session.current;
    if (sending.current || board.kind !== 'ready' || !watch || watch.signal.aborted) return;
    const { preview } = board;
    const { signal, access } = watch;
    sending.current = true;
    setBoard({ kind: 'opening' });
    try {
      const failure = await followBoardLink({ client, source, sourceKey: key, watch, preview }, navigate);
      if (failure && !signal.aborted) setBoard({ kind: failure });
    } catch (error) {
      if (!signal.aborted) setBoard({ kind: linkFailure(client, access, preview.id, error, false) });
    } finally {
      sending.current = false;
    }
  }

  return { board, chooseBoard };
}

import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';

import { readErrorMessage } from '../../api/errors';
import { currentAccessKey, handleDirectAccessError } from '../../api/session';
import { ExportFailure } from './failure';

/** The files a dashboard can be exported as. */
export type ExportFormat = 'pdf' | 'xlsx';

/** What a finished file tells the viewer. */
export interface ExportOutcome {
  fileName: string;
  /** Pages of a PDF; 0 for a workbook. */
  pages: number;
  /** Sheets of a workbook, its overview included; 0 for a PDF. */
  sheets: number;
  cards: number;
  tabs: number;
  /** Cards the file shows without their data: they failed, or their rows were cut. */
  lost: { id: number; title: string; cause: string }[];
}

export type JobState =
  | { phase: 'idle' }
  | { phase: 'running'; done: number; total: number }
  | { phase: 'ready'; outcome: ExportOutcome }
  | { phase: 'partial'; outcome: ExportOutcome }
  | { phase: 'failed'; cause: string };

/** Runs the job; `progress` says how many cards are done of how many. */
export type Job = (signal: AbortSignal, progress: (done: number, total: number) => void) => Promise<ExportOutcome>;

const IDLE: JobState = { phase: 'idle' };

/** The sentence for a job that threw: a readable cause, or the server's code or a missing connection as every screen words them. */
function causeOf(error: unknown): string {
  if (error instanceof ExportFailure) {
    return error.reason;
  }
  return readErrorMessage(error);
}

/**
 * One export at a time: running it replaces any earlier receipt, cancelling
 * stops the requests in flight, and leaving the page drops it (docs/design/share.md, "The receipt strip").
 */
export function useExportJob() {
  const client = useQueryClient();
  const [state, setState] = useState<JobState>(IDLE);
  const controller = useRef<AbortController | null>(null);
  const last = useRef<Job | null>(null);

  const run = useCallback(async (job: Job) => {
    controller.current?.abort();
    const key = currentAccessKey(client);
    const mine = new AbortController();
    controller.current = mine;
    last.current = job;
    setState({ phase: 'running', done: 0, total: 0 });
    try {
      const outcome = await job(mine.signal, (done, total) => {
        if (!mine.signal.aborted) {
          setState({ phase: 'running', done, total });
        }
      });
      if (!mine.signal.aborted) {
        setState({ phase: outcome.lost.length > 0 ? 'partial' : 'ready', outcome });
      }
    } catch (error) {
      handleDirectAccessError(client, key, error);
      if (!mine.signal.aborted) {
        setState({ phase: 'failed', cause: causeOf(error) });
      }
    }
  }, [client]);

  const cancel = useCallback(() => {
    controller.current?.abort();
    setState(IDLE);
  }, []);

  const retry = useCallback(() => {
    if (last.current !== null) {
      void run(last.current);
    }
  }, [run]);

  useEffect(() => () => controller.current?.abort(), []);
  return { state, run, cancel, retry, dismiss: cancel };
}

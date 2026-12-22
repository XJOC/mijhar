import { useEffect, useRef, useState, type ReactNode } from 'react';

import { errorMessage } from '../../api/errors';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import { useBuilderEnv } from './BuilderContext';
import { StagePreview } from './StagePreview';
import { joinCounts, runStage } from './stageQuery';

interface Counts { before: number; all: number; hits: number }

/** `lead` is an action that shares the line of "أثر الربط", which then reads as a plain named action like it. */
export function JoinStats({ index, lead, plain }: { index: number; lead?: ReactNode; plain?: string }) {
  const env = useBuilderEnv();
  const request = joinCounts(env.def, index);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  async function load() {
    setPending(true);
    setError(null);
    try {
      const prior = await runStage(env, request.before);
      if (!active.current) return;
      const current = await runStage(env, request.all);
      const before = Number(prior.rows[0]?.[0]);
      const all = Number(current.rows[0]?.[0]);
      const hits = Number(current.rows[0]?.[1] ?? 0);
      if (![before, all, hits].every(Number.isSafeInteger) || all < before || all < hits) throw new Error('inconsistent row counts');
      setCounts({ before, all, hits });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }
  const word = t(pending ? 'state.loading' : error ? 'action.retry' : 'builder.join_effect');
  return <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-label [&>span]:rounded-sm [&>span]:bg-panel [&>span]:px-2 [&>span]:py-1" aria-live="polite">
    {lead}
    {plain
      ? <button type="button" disabled={pending} onClick={() => void load()} className={plain}>{word}</button>
      : <Button disabled={pending} onClick={() => void load()}>{word}</Button>}
    {lead && counts && <span aria-hidden="true" className="h-0 basis-full !p-0" />}
    {error && <span role="alert" className="text-down">{error}</span>}
    {!pending && !error && counts && <>
      <span>{t('builder.join_base')} {formatNumber(counts.before)}</span>
      <span>{t('builder.join_all')} {formatNumber(counts.all)}</span>
      <span>{t('builder.join_hits')} {formatNumber(counts.hits)}</span>
      {counts.all > counts.before && <span className="text-warn">{t('builder.join_more')} {formatNumber(counts.all - counts.before)}</span>}
      {counts.all > counts.hits && <span className="inline-flex items-center gap-1">{formatNumber(counts.all - counts.hits)} <StagePreview query={request.misses} unmatched /></span>}
    </>}
  </div>;
}

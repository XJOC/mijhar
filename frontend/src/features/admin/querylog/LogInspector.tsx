import { useEffect, useRef } from 'react';

import { t } from '../../../i18n';
import { GroupDetail } from './GroupDetail';
import { InspectorSkeleton } from './LogStates';
import { apiFilters } from './logView';
import { scopeText } from './logWords';
import { RunDetail } from './RunDetail';
import type { Shown } from './screenModel';
import type { LogViewControls } from './useLogView';

interface LogInspectorProps {
  shown: Shown | null;
  loading: boolean;
  controls: LogViewControls;
  now: Date;
  /** Set on the sheet, which has a close button. */
  onClose?: (() => void) | undefined;
}

function Detail({ shown, controls, now, onClose }: Omit<LogInspectorProps, 'loading' | 'shown'> & { shown: Shown }) {
  const { view, select, show } = controls;
  const pickRun = (from: string | null) => (id: number) => select({ kind: 'run', id, from });
  if (shown.kind === 'run') {
    const { from } = shown;
    return <RunDetail id={shown.id} now={now} onClose={onClose} onPickRun={pickRun(from)} onBack={from === null ? undefined : () => select({ kind: 'group', key: from })} />;
  }
  const { group } = shown;
  // A group's figures are whole whatever the status filter, so its detail is read without it.
  const filters = apiFilters({ ...view, status: [] });
  return (
    <GroupDetail
      group={group}
      filters={filters}
      scope={scopeText(view, false)}
      now={now}
      onClose={onClose}
      onPickRun={pickRun(group.key)}
      onAllRuns={() => show({ tab: 'runs', card: group.key, status: [], selection: null })}
    />
  );
}

export function LogInspector({ shown, loading, ...rest }: LogInspectorProps) {
  const body = useRef<HTMLDivElement>(null);
  const key = shown === null ? '' : shown.kind === 'group' ? shown.group.key : `r${String(shown.id)}`;
  // A new detail starts at its top.
  useEffect(() => {
    body.current?.parentElement?.scrollTo({ top: 0 });
  }, [key]);
  return (
    <div ref={body} key={key} className="flex animate-swap flex-col gap-4 px-4 pt-3.5 pb-4.5 motion-reduce:animate-none">
      {loading && <InspectorSkeleton />}
      {!loading && shown === null && <p className="py-3 text-control text-ink-2">{t('querylog.pick')}</p>}
      {!loading && shown !== null && <Detail shown={shown} {...rest} />}
    </div>
  );
}

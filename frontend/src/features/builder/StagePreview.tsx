import { useCallback, useEffect, useState } from 'react';

import type { BuilderDef } from '../../api/builder';
import { errorMessage } from '../../api/errors';
import type { QueryResult } from '../../api/types';
import { Button } from '../../components/Button';
import { DataTable } from '../../components/DataTable';
import { Icon } from '../../components/icons';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { Panel, PanelBody } from './Panel';
import { runStage } from './stageQuery';

interface SamplePanelProps {
  title: string;
  query: BuilderDef;
  anchor: HTMLElement;
  onClose: () => void;
}

/** Up to ten rows at a step, read when the panel opens. */
export function SamplePanel({ title, query, anchor, onClose }: SamplePanelProps) {
  const builder = useBuilderEnv();
  const [sample, setSample] = useState<QueryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  // What was asked when the panel opened; a later change of the question does not read again.
  const [asked] = useState({ builder, query });
  const load = useCallback(
    () =>
      runStage(asked.builder, asked.query).then(
        (result) => setSample(result),
        (cause: unknown) => setError(errorMessage(cause)),
      ),
    [asked],
  );
  useEffect(() => {
    void load();
  }, [load]);
  const retry = () => {
    setError(null);
    void load();
  };
  return (
    <Panel title={title} anchor={anchor} onClose={onClose}>
      <PanelBody>
        <div className="stage-sample px-3">
          <p className="mb-2 text-label text-muted">{t('builder.preview_sample')}</p>
          {error !== null ? (
            <p role="alert">{error} <Button onClick={retry}>{t('action.retry')}</Button></p>
          ) : sample === null ? <Skeleton lines={3} /> : <DataTable result={sample} footer={false} />}
        </div>
      </PanelBody>
    </Panel>
  );
}

export function StagePreview({ query, unmatched = false }: { query: BuilderDef; unmatched?: boolean }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const title = t(unmatched ? 'builder.join_misses' : 'builder.preview_step');
  return (
    <>
      <button type="button" aria-label={title} title={title} aria-haspopup="dialog"
        className="inline-flex min-h-9 min-w-9 items-center justify-center gap-1 rounded-sm text-label text-accent-text hover:bg-accent-wash"
        onClick={(event) => setAnchor(event.currentTarget)}>
        <Icon name="play" size={16} />{unmatched && title}
      </button>
      {anchor && <SamplePanel title={title} query={query} anchor={anchor} onClose={() => setAnchor(null)} />}
    </>
  );
}

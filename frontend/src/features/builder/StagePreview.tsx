import { useState } from 'react';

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

export function StagePreview({ query, unmatched = false }: { query: BuilderDef; unmatched?: boolean }) {
  const env = useBuilderEnv();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [sample, setSample] = useState<QueryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const title = t(unmatched ? 'builder.join_misses' : 'builder.preview_step');
  async function load() {
    setPending(true);
    setError(null);
    try {
      setSample(await runStage(env, query));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <button type="button" aria-label={title} title={title} aria-haspopup="dialog" disabled={pending}
        className="inline-flex min-h-9 min-w-9 items-center justify-center gap-1 rounded-sm text-label text-accent-text hover:bg-accent-wash"
        onClick={(event) => { setAnchor(event.currentTarget); void load(); }}>
        <Icon name="play" size={16} />{unmatched && title}
      </button>
      {anchor && <Panel title={title} anchor={anchor} onClose={() => setAnchor(null)}>
        <PanelBody>
          <div className="stage-sample px-3">
            <p className="mb-2 text-label text-muted">{t('builder.preview_sample')}</p>
            {pending ? <Skeleton lines={3} /> : error ? (
              <p role="alert">{error} <Button onClick={() => void load()}>{t('action.retry')}</Button></p>
            ) : sample && <DataTable result={sample} footer={false} />}
          </div>
        </PanelBody>
      </Panel>}
    </>
  );
}

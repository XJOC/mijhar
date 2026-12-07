import { useState } from 'react';

import type { DashboardFilter } from '../../api/types';
import { errorMessage } from '../../api/errors';
import { Button } from '../../components/Button';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { FilterValueInput } from './FilterValueInput';
import { PreviewResult } from './PreviewResult';
import { toPreviewBody, type ValueTexts } from './previewInput';
import type { usePreview } from './usePreview';
import type { WidgetForm } from './widgetInput';

interface PreviewPanelProps {
  filters: readonly DashboardFilter[];
  form: WidgetForm;
  preview: ReturnType<typeof usePreview>;
}

/** Trial filter values, the run button, and the result or the reason it failed. */
export function PreviewPanel({ filters, form, preview }: PreviewPanelProps) {
  const [texts, setTexts] = useState<ValueTexts>({});
  const run = () => preview.run(toPreviewBody(form.sql_query, filters, texts));

  return (
    <section className="flex flex-col gap-3 rounded-sm border border-seam p-3">
      <h2 className="font-semibold">{t('preview.title')}</h2>
      {filters.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {filters.map((filter) => (
            <FilterValueInput
              key={filter.name}
              filter={filter}
              text={texts[filter.name] ?? ''}
              onChange={(text) => setTexts({ ...texts, [filter.name]: text })}
              onEnter={run}
            />
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={run} disabled={preview.pending}>
          {preview.pending ? t('preview.running') : t('preview.run')}
        </Button>
        {filters.length > 0 && <span className="text-label-small text-muted">{t('preview.values_hint')}</span>}
      </div>
      <PreviewOutcome preview={preview} form={form} />
    </section>
  );
}

function PreviewOutcome({ preview, form }: Pick<PreviewPanelProps, 'preview' | 'form'>) {
  if (preview.pending) {
    return <Skeleton lines={4} />;
  }
  if (preview.error !== null) {
    // The run button above is the retry.
    return (
      <p role="alert" className="rounded-sm border border-down p-2 text-control text-down">
        {errorMessage(preview.error)}
      </p>
    );
  }
  if (preview.result === null) {
    return <p className="text-control text-muted">{t('preview.not_run')}</p>;
  }
  return <PreviewResult result={preview.result} form={form} />;
}

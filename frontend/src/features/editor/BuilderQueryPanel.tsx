import { lazy, Suspense, useId, useState } from 'react';

import { errorMessage } from '../../api/errors';
import { Button } from '../../components/Button';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { useLink } from '../builder/BuilderContext';
import { sourceKey } from '../builder/missing';
import { useSubjectText } from '../questions/words';
import { PhoneToggle, RunMeta } from './QueryPanel';
import { RunButton } from './RunButton';
import type { BuilderCard } from './useBuilderCard';
import type { Preview } from './usePreview';

// The linked SQL block is part of the builder, so it loads with it.
const LinkedSql = lazy(() => import('../builder/LinkedSql').then((module) => ({ default: module.LinkedSql })));

interface BuilderQueryPanelProps {
  builder: BuilderCard;
  preview: Preview;
  onRun: () => void;
  runPrimary: boolean;
}

/** The inline warning before the text is taken over: it detaches the card from the builder. Not a modal. */
function DetachBand({ onStay, onDetach }: { onStay: () => void; onDetach: () => void }) {
  const words = useSubjectText();
  return (
    <div role="group" aria-label={words('builder.detach_title')} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-md border border-warn/55 bg-warn/7 px-3 py-2.5">
      <p className="flex max-w-[62ch] items-start gap-2 text-label text-ink text-pretty">
        <Icon name="warn" size={16} className="mt-1 text-warn" />
        <span>{words('builder.detach_warning')}</span>
      </p>
      <div className="flex gap-2">
        <Button onClick={onStay}>{t('builder.detach_stay')}</Button>
        <Button onClick={onDetach}>{t('builder.detach_go')}</Button>
      </div>
    </div>
  );
}

/** Why the preview does not run by itself: the tables are big, or one of them is a view with no estimate. */
function WaitingReason({ builder }: { builder: BuilderCard }) {
  const verdict = builder.verdict;
  if (verdict === null || verdict.auto || verdict.reason === 'missing') {
    return null;
  }
  return <p className="text-label text-muted text-pretty">{t(verdict.reason === 'view' ? 'builder.wait_view' : 'builder.wait_large')}</p>;
}

/** The database's error with its next step. */
function PreviewFailure({ error, onRerun }: { error: unknown; onRerun: () => void }) {
  return (
    <p role="alert" className="text-label text-down text-pretty">
      {errorMessage(error)} {t('builder.error_next')}{' '}
      <button type="button" onClick={onRerun} className="underline underline-offset-3">
        {t('builder.retry')}
      </button>
    </p>
  );
}

/** Under the SQL: the database's error, how to start from SQL, or how to read the link. */
function BuilderFoot({ builder, error, onRerun }: { builder: BuilderCard; error: unknown; onRerun: () => void }) {
  if (error !== null) {
    return <PreviewFailure error={error} onRerun={onRerun} />;
  }
  if (builder.def?.table === '') {
    return (
      <p className="text-label text-muted">
        {t('builder.write_sql_hint')}{' '}
        <button type="button" onClick={builder.startSql} className="text-accent-text underline underline-offset-3">
          {t('builder.write_sql')}
        </button>
      </p>
    );
  }
  return <p className="text-label text-muted">{t('builder.hover_hint')}</p>;
}

/** The meta line: reading the tables, running, the failure, or when the preview last ran and how many rows. */
function BuilderMeta({ builder, preview }: { builder: BuilderCard; preview: Preview }) {
  if (builder.schema.isPending) {
    return <span className="text-label text-muted">{t('builder.loading_schema')}</span>;
  }
  if (preview.error !== null && !preview.pending) {
    return <span className="text-label text-down">{t('builder.run_failed')}</span>;
  }
  if (builder.broken) {
    return null;
  }
  const auto = builder.verdict?.auto === true;
  return <RunMeta preview={preview} stale={false} label={auto ? 'builder.updated_by_itself' : 'editor.last_run'} capped={builder.capped} />;
}

/**
 * The SQL block of a builder card: read-only, titled "SQL المولَّد", tied line by line to the choices that wrote
 * it. Its bar holds the meta, "تحرير SQL" and "تشغيل" (docs/design/builder.md, Generated SQL).
 */
export function BuilderQueryPanel({ builder, preview, onRun, runPrimary }: BuilderQueryPanelProps) {
  const labelId = useId();
  const bodyId = useId();
  const [open, setOpen] = useState(false);
  const link = useLink();
  const goneKeys = new Set(builder.missing.map((item) => sourceKey(item.source)));
  const empty = builder.def?.table === '';
  return (
    <section className="flex flex-col gap-2 border-b border-seam px-6 pt-3 pb-2.5 max-sheet:px-4.5 max-phone:order-4 max-phone:border-b-0 max-phone:px-3.5">
      <div className="flex items-center justify-between gap-3">
        <h2 id={labelId} className="text-label font-medium text-ink-2">
          SQL {t('builder.sql_generated')} <span className="font-normal text-muted">{t('builder.sql_by_builder')}</span>
        </h2>
        <PhoneToggle open={open} onToggle={() => setOpen(!open)} lines={builder.lines.length} controls={bodyId} />
        <div className="flex items-center gap-3 max-phone:hidden">
          <BuilderMeta builder={builder} preview={preview} />
          {!empty && (
            <Button onClick={builder.askDetach} aria-expanded={builder.warning}>
              <Icon name="edit" />
              {t('builder.edit_sql')}
            </Button>
          )}
          <RunButton onRun={onRun} pending={preview.pending} primary={runPrimary} disabled={!builder.runnable} shortcut />
        </div>
      </div>
      <div id={bodyId} className={`flex flex-col gap-2 ${open ? '' : 'max-phone:hidden'}`}>
        {builder.warning && <DetachBand onStay={builder.stay} onDetach={builder.detach} />}
        <Suspense fallback={<div className="h-20 rounded-md border border-seam bg-bg" />}>
          <LinkedSql
            lines={builder.lines}
            labelId={labelId}
            lit={link.lit}
            onLit={link.setLit}
            fresh={builder.fresh}
            goneKeys={goneKeys}
            onEditAttempt={builder.askDetach}
            placeholder={t('builder.sql_placeholder')}
          />
        </Suspense>
        <WaitingReason builder={builder} />
        <BuilderFoot builder={builder} error={preview.error} onRerun={onRun} />
      </div>
    </section>
  );
}

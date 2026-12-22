import { lazy, Suspense, useId, useState, type ReactNode } from 'react';

import { errorMessage } from '../../api/errors';
import { Button } from '../../components/Button';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { useLink } from '../builder/BuilderContext';
import { sourceKey } from '../builder/missing';
import { useSubjectText } from '../questions/words';
import { RunMeta } from './QueryPanel';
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
  /** The suggested shapes and the way to all of them. */
  shapes?: ReactNode;
  /** "المزيد". */
  more?: ReactNode;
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

/** Under the SQL: the database's error, why no SQL is theirs, or how to read the link. */
function BuilderFoot({ builder, error, onRerun }: { builder: BuilderCard; error: unknown; onRerun: () => void }) {
  if (error !== null) {
    return <PreviewFailure error={error} onRerun={onRerun} />;
  }
  return <p className="text-label text-muted">{t(builder.limited ? 'build.no_sql' : 'builder.hover_hint')}</p>;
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

function HistoryButton({ turn, onClick }: { turn: 'undo' | 'redo'; onClick: (() => void) | undefined }) {
  return (
    <Button disabled={!onClick} onClick={onClick} className="border-transparent px-2">
      {/* The arrow turns back against the reading direction for undo. */}
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
        className={turn === 'redo' ? 'ltr:-scale-x-100' : 'rtl:-scale-x-100'}>
        <path d="M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-4" />
      </svg>
      {t(turn === 'undo' ? 'builder.preview_undo' : 'builder.preview_redo')}
    </Button>
  );
}

/** The tools line between the rows and the answer, with the generated SQL folded under it. */
export function BuilderQueryPanel({ builder, preview, onRun, runPrimary, shapes, more }: BuilderQueryPanelProps) {
  const labelId = useId();
  const bodyId = useId();
  const [open, setOpen] = useState(false);
  const link = useLink();
  const goneKeys = new Set(builder.missing.map((item) => sourceKey(item.source)));
  const expanded = open || builder.warning;
  return (
    <section className="flex shrink-0 flex-col gap-2 px-4 py-1.5 max-phone:px-3.5">
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <HistoryButton turn="undo" onClick={builder.undo} />
        <HistoryButton turn="redo" onClick={builder.redo} />
        {shapes}
        {!builder.limited && <Button onClick={() => setOpen(!open)} aria-expanded={expanded} aria-controls={bodyId} className="border-transparent px-2">
          <Icon name="sql" size={16} />{t('builder.view_sql')}
        </Button>}
        <div className="ms-auto flex flex-wrap items-center gap-1.5">
          {/* Two short lines beside the run, so the tools keep to one. */}
          <div className="max-w-40 text-end leading-tight"><BuilderMeta builder={builder} preview={preview} /></div>
          <RunButton onRun={onRun} pending={preview.pending} primary={runPrimary} disabled={!builder.runnable} />
          {more}
        </div>
      </div>
      <WaitingReason builder={builder} />
      {preview.error !== null && <BuilderFoot builder={builder} error={preview.error} onRerun={onRun} />}
      {!builder.limited && <div id={bodyId} hidden={!expanded} className="flex flex-col gap-2 pb-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id={labelId} className="text-label font-medium text-ink-2">
            SQL {t('builder.sql_generated')} <span className="font-normal text-muted">{t('builder.sql_by_builder')}</span>
          </h2>
          <Button onClick={builder.askDetach} aria-expanded={builder.warning}><Icon name="edit" />{t('builder.edit_sql')}</Button>
        </div>
        {builder.warning && <DetachBand onStay={builder.stay} onDetach={builder.detach} />}
        {expanded && <Suspense fallback={<div className="h-20 rounded-md border border-seam bg-bg" />}>
          <LinkedSql lines={builder.lines} labelId={labelId} lit={link.lit} onLit={link.setLit}
            fresh={builder.fresh} goneKeys={goneKeys} onEditAttempt={builder.askDetach} placeholder={t('builder.sql_placeholder')} />
        </Suspense>}
        {preview.error === null && <BuilderFoot builder={builder} error={null} onRerun={onRun} />}
      </div>}
    </section>
  );
}

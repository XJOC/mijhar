import { lazy, Suspense, useId } from 'react';

import { errorMessage } from '../../api/errors';
import { Button } from '../../components/Button';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { useLink } from '../builder/BuilderContext';
import { sourceKey } from '../builder/missing';
import { useSubjectText } from '../questions/words';
import type { BuilderCard } from './useBuilderCard';

// The linked SQL block is part of the builder, so it loads with it.
const LinkedSql = lazy(() => import('../builder/LinkedSql').then((module) => ({ default: module.LinkedSql })));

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
      {/* The messages carry no full stop, so the next step takes a line of its own. */}
      <span className="block">{errorMessage(error)}</span>
      {t('builder.error_next')}{' '}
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

/** "تراجع" and "إعادة". */
export function HistoryButtons({ builder }: { builder: BuilderCard }) {
  return (['undo', 'redo'] as const).map((turn) => (
    <Button key={turn} disabled={!builder[turn]} onClick={builder[turn]} title={t(turn === 'undo' ? 'builder.preview_undo' : 'builder.preview_redo')} className="border-transparent px-2 max-phone:h-11">
      <Icon name={turn} size={16} className="ltr:-scale-x-100" />
      {/* The words give way to the arrows when the shapes need the room, and on a narrow line. */}
      <span className="@min-[1060px]:@max-[1200px]:sr-only @max-[960px]:sr-only">{t(turn === 'undo' ? 'builder.preview_undo' : 'builder.preview_redo')}</span>
    </Button>
  ));
}

interface SqlProps {
  builder: BuilderCard;
  open: boolean;
  id: string;
}

/** "عرض SQL", for whoever may see the question's SQL. */
export function SqlToggle({ builder, open, id, onToggle }: SqlProps & { onToggle: () => void }) {
  if (builder.limited) return null;
  return (
    <Button onClick={onToggle} aria-expanded={open || builder.warning} aria-controls={id} className="border-transparent px-2 max-phone:h-11">
      <Icon name="sql" size={16} /><span className="@max-[900px]:sr-only">{t('builder.view_sql')}</span>
    </Button>
  );
}

/** Under the answer's line: why the preview waits or failed, and the generated SQL when it is asked for. */
export function SqlNotes({ builder, error, onRun, open, id }: SqlProps & { error: unknown; onRun: () => void }) {
  const labelId = useId();
  const link = useLink();
  const goneKeys = new Set(builder.missing.map((item) => sourceKey(item.source)));
  const expanded = !builder.limited && (open || builder.warning);
  return (
    <div className="flex max-h-[60%] shrink-0 flex-col gap-2 overflow-auto px-4 py-1.5 empty:hidden max-phone:max-h-none max-phone:px-3.5">
      <WaitingReason builder={builder} />
      {error !== null && <BuilderFoot builder={builder} error={error} onRerun={onRun} />}
      {!builder.limited && <div id={id} hidden={!expanded} className="flex flex-col gap-2 pb-1">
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
        {error === null && <BuilderFoot builder={builder} error={null} onRerun={onRun} />}
      </div>}
    </div>
  );
}

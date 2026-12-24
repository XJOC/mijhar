import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { readErrorMessage } from '../../api/errors';
import { Button, buttonClass } from '../../components/Button';
import { RECOVERY_ACTION } from '../../components/ErrorState';
import { Icon } from '../../components/icons';
import { SkeletonBar } from '../../components/Skeleton';
import { t, type MessageKey } from '../../i18n';
import { useSubjectText } from '../questions/words';
import { formatNumber } from './charts/format';
import type { FilterOwner } from './useFilterValues';
import type { ValueList } from './valueList';

function NoteBox({ children }: { children: ReactNode }) {
  return <div className="flex min-h-0 flex-col items-start gap-1 overflow-y-auto wrap-anywhere px-2.5 pt-3.5 pb-2.5 text-control text-ink-2 text-pretty">{children}</div>;
}

const SUB = 'text-label text-muted';

/** The way to the filter's setup, where the source is edited, for whoever may edit it. */
function SetupLink({ owner, className = '' }: { owner: FilterOwner; className?: string }) {
  return (
    <Link to={`/${owner.kind}/${String(owner.id)}/edit`} className={`${buttonClass()} no-underline ${className}`}>
      {t('valuelist.open_setup')}
    </Link>
  );
}

const SKELETON_WIDTHS = ['w-[58%]', 'w-[42%]', 'w-[66%]', 'w-[50%]', 'w-[38%]', 'w-[61%]'] as const;

/** Six placeholder rows shaped like the real ones, boxes included for a multiple choice. */
export function LoadingRows({ multiple }: { multiple: boolean }) {
  return (
    <div role="status" aria-label={t('valuelist.search_loading')} aria-busy="true" className="min-h-0 flex-1 overflow-hidden p-1.5">
      {SKELETON_WIDTHS.map((width) => (
        <div key={width} className="flex h-field items-center gap-2.5 ps-2 max-phone:h-12">
          {multiple && <SkeletonBar className="size-4" />}
          <SkeletonBar className={width} />
        </div>
      ))}
    </div>
  );
}

interface NoteProps {
  name: string;
  /** The filter's owner for whoever may edit the source, who gets the way to the setup; else null. */
  setupFor: FilterOwner | null;
}

export function EmptyNote({ name, setupFor }: NoteProps) {
  const words = useSubjectText();
  return (
    <NoteBox>
      <p>{t('valuelist.empty').replace('{name}', name)}</p>
      <p className={SUB}>{words(setupFor === null ? 'valuelist.empty_viewer' : 'valuelist.empty_admin')}</p>
      {setupFor !== null && <SetupLink owner={setupFor} className="mt-2.5" />}
    </NoteBox>
  );
}

/** A result that is not a list: its sentence says what the query must return. */
export function ProblemNote({ message, setupFor }: { message: MessageKey; setupFor: FilterOwner | null }) {
  return (
    <NoteBox>
      <p>{t(message)}</p>
      {setupFor !== null && <SetupLink owner={setupFor} className="mt-2.5" />}
    </NoteBox>
  );
}

interface FailedNoteProps extends NoteProps {
  error: unknown;
  /** The viewer already chose values, which the cards keep using. */
  hasValues: boolean;
  onRetry: () => void;
}

/**
 * The list failed. A retry is always offered, even for a refused query (422)
 * or a project that is gone (404): the admin may fix the source while the
 * viewer has the panel open, and a retry costs one request. The cause is the
 * code's Arabic sentence, never the code.
 */
export function FailedNote({ name, setupFor, error, hasValues, onRetry }: FailedNoteProps) {
  const words = useSubjectText();
  return (
    <NoteBox>
      <p>{t('valuelist.failed').replace('{name}', name)}</p>
      <p className={SUB}>{words(hasValues ? 'valuelist.failed_keep' : 'valuelist.failed_none')}</p>
      <p role="alert" className="mt-1.5 text-ink-2">
        {readErrorMessage(error)}
      </p>
      <div className="mt-2.5 flex max-w-full shrink-0 flex-wrap gap-2">
        <Button className={RECOVERY_ACTION} onClick={onRetry}>
          <Icon name="refresh" />
          {t('action.retry')}
        </Button>
        {setupFor !== null && <SetupLink owner={setupFor} />}
      </div>
    </NoteBox>
  );
}

interface NoMatchProps {
  query: string;
  list: ValueList;
  /** Applies the typed text as a value; offered only where the list shows what it sends. */
  onUseTyped: () => void;
}

/** A search that matched nothing, and what the viewer can do next. */
export function NoMatchNote({ query, list, onUseTyped }: NoMatchProps) {
  const words = useSubjectText();
  const typed = list.truncated && !list.labelled;
  let hint: MessageKey = 'valuelist.no_match_hint';
  if (list.truncated) {
    hint = typed ? 'valuelist.no_match_typed' : 'valuelist.no_match_labelled';
  }
  const shown = query.trim();
  return (
    <NoteBox>
      <p>
        {t(list.truncated ? 'valuelist.no_match_cut' : 'valuelist.no_match')
          .replace('{query}', shown)
          .replace('{count}', formatNumber(list.options.length))}
      </p>
      <p className={SUB}>{words(hint)}</p>
      {typed && (
        <Button className="mt-2.5" onClick={onUseTyped}>
          {t('valuelist.use_typed').replace('{query}', shown)}
        </Button>
      )}
    </NoteBox>
  );
}

import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { Breadcrumbs, type Crumb } from '../../components/Breadcrumbs';
import { Button, buttonClass } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { RequestError } from '../../components/form';
import { t } from '../../i18n';
import { suggestedName } from '../builder/outputNames';
import { formatRunTime } from '../dashboards/runTime';
import { useSubjectText } from '../questions/words';
import type { CardDraft } from './useCardDraft';
import { useLeaveGuard } from './useLeaveGuard';

export interface EditorHeaderProps {
  /** Where what is being edited lives. */
  crumbs: Crumb[];
  /** Where cancel goes. */
  cancelTo: string;
  title: string;
  onTitle: (title: string) => void;
  /** A name from the question's own words, offered while the field is empty. */
  suggestedTitle?: string | undefined;
  note: string;
  /** When the shown answer arrived; said after the note, on the builder's desk. */
  updatedAt?: number | undefined;
  /** The note turns warn while the preview needs a run. */
  noteWarn: boolean;
  savePrimary: boolean;
  saveDisabled: boolean;
  saving: boolean;
  /** The failed save, or the element that words it. */
  saveError: unknown;
  errorLine?: ReactNode;
  /** Beside the title: the select that puts a new card on a dashboard, or a question in a folder. */
  beside?: ReactNode;
  /** Under the title: what a save reaches beyond this screen. */
  under?: ReactNode;
}

/** When the desk's answer arrived: nothing for a SQL card, a run in flight or a failed one. */
export function updatedAt({ builder, preview }: CardDraft): number | undefined {
  return builder.active && !preview.pending && preview.error === null ? preview.lastGood?.at : undefined;
}

/** The builder's words for the question, to offer as its name. */
export function suggestedTitle({ builder }: CardDraft): string | undefined {
  const { def, labels } = builder;
  return def === null ? undefined : suggestedName(def, labels) || undefined;
}

// Keep actions in reading order: a sticky row can cover focused controls when its message wraps.
export function EditorHeader(props: EditorHeaderProps) {
  const words = useSubjectText();
  const offered = props.title.trim() === '' && props.suggestedTitle ? props.suggestedTitle : undefined;
  return (
    <div className="flex items-end justify-between gap-6 border-b border-seam px-6 pt-2.5 pb-3 max-phone:contents">
      <div className="min-w-0 flex-1 max-phone:flex-none max-phone:border-b max-phone:border-seam max-phone:px-3.5 max-phone:py-3">
        <Breadcrumbs items={props.crumbs} />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <input
            value={props.title}
            onChange={(event) => props.onTitle(event.target.value)}
            aria-label={words('widgets.name')}
            placeholder={offered ?? words('widgets.name')}
            className={`mt-0.5 block ${offered === undefined ? 'w-full max-w-140' : 'field-sizing-content w-auto max-w-full'} border-b border-dashed border-seam-strong bg-transparent pb-0.5 text-headline font-semibold text-ink placeholder:text-muted hover:border-seam-strong focus:border-solid focus:border-accent focus:outline-none`}
          />
          {offered !== undefined && <Button onClick={() => props.onTitle(offered)} className="max-phone:h-11">{t('desk.use_name')}</Button>}
          {props.beside}
        </div>
        {props.under}
      </div>
      <div className="flex items-center gap-2 max-phone:flex-wrap max-phone:justify-end max-phone:border-b max-phone:border-seam-strong max-phone:bg-panel max-phone:px-3.5 max-phone:py-2.5">
        <span role="status" className={`me-1.5 text-label whitespace-nowrap max-phone:whitespace-normal max-phone:min-w-0 max-phone:flex-1 max-phone:basis-24 max-phone:wrap-anywhere ${props.noteWarn ? 'text-warn' : 'text-muted'}`}>
          {props.note}
          {props.updatedAt !== undefined && <span className="text-muted"> · {t('desk.updated').replace('{time}', formatRunTime(props.updatedAt).slice(0, 5))}</span>}
        </span>
        {props.errorLine ?? <RequestError error={props.saveError} />}
        <Link to={props.cancelTo} className={`${buttonClass()} no-underline max-phone:h-auto max-phone:min-h-11 max-phone:whitespace-normal`}>
          {t('action.cancel')}
        </Link>
        <Button
          type="submit"
          variant={props.savePrimary ? 'primary' : 'secondary'}
          disabled={props.saveDisabled || props.saving}
          className="max-phone:h-auto max-phone:min-h-11 max-phone:whitespace-normal"
        >
          {props.saving ? t('form.saving') : words('widgets.save')}
        </Button>
      </div>
    </div>
  );
}

/** "تخرج بلا حفظ؟", asked once when a way out would lose what was not saved. */
export function LeaveGuard({ done }: { done: () => boolean }) {
  const blocker = useLeaveGuard(done);
  if (blocker.state !== 'blocked') return null;
  const stay = () => blocker.reset();
  return (
    <Dialog
      title={t('desk.leave_title')}
      onClose={stay}
      onSubmit={stay}
      actions={<>
        <Button type="submit" variant="primary">{t('desk.stay')}</Button>
        <Button onClick={() => blocker.proceed()}>{t('desk.leave')}</Button>
      </>}
    >
      <p className="text-control text-ink-2">{t('desk.leave_text')}</p>
    </Dialog>
  );
}

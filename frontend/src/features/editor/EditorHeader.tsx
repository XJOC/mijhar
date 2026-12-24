import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { Breadcrumbs, type Crumb } from '../../components/Breadcrumbs';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { RECOVERY_ACTION } from '../../components/ErrorState';
import { RequestError } from '../../components/form';
import { t } from '../../i18n';
import { hasTable } from '../builder/defOps';
import { LINE_ACTION } from '../dashboards/cardTools';
import { useSubjectText } from '../questions/words';
import { HistoryButtons } from './HistoryButtons';
import type { CardDraft } from './useCardDraft';
import { useLeaveGuard } from './useLeaveGuard';

export interface EditorHeaderProps {
  draft: CardDraft;
  /** Where cancel goes. */
  cancelTo: string;
  /** Where a card lives. A question's own place is asked for when it is saved, or said beside it. */
  crumbs?: Crumb[] | undefined;
  /** What holds the save from outside the form, in words. */
  refusal?: string | undefined;
  /** Another button on the screen is the next step, so the save does not lead. */
  waits?: boolean;
  /** The failed save in the host's own words; null where a dialog says it. */
  failure?: ReactNode;
  /** Under the name: where it is saved, and what a save reaches beyond this screen. */
  beside?: ReactNode;
}

/** A finger's target on every screen: the two ways out of the editor are pressed on a tablet as on a phone. */
const HEADER_ACTION = `${RECOVERY_ACTION} min-h-11! min-w-11`;

function Cancel({ to }: { to: string }) {
  return (
    <Link to={to} className={`${LINE_ACTION} ${HEADER_ACTION}`}>
      {t('action.cancel')}
    </Link>
  );
}

/** Before a table is chosen there is nothing to name or save: only the way back. */
function StartActions({ draft, cancelTo }: Pick<EditorHeaderProps, 'draft' | 'cancelTo'>) {
  const { builder } = draft;
  return (
    <div className="flex items-center gap-1">
      {(builder.undo ?? builder.redo) !== undefined && <HistoryButtons builder={builder} />}
      <Cancel to={cancelTo} />
    </div>
  );
}

/** What stands between the person and the save. A screen reader hears it also when nothing does. */
function Note({ draft, refusal }: Pick<EditorHeaderProps, 'draft' | 'refusal'>) {
  const words = useSubjectText();
  const { note, noteWarn, saveDisabled } = draft.status;
  // Nothing is at risk before the first change, so nothing warns then.
  const warn = refusal !== undefined || (noteWarn && draft.dirty);
  return (
    <span role="status" className={warn || saveDisabled ? `text-control wrap-anywhere ${warn ? 'text-warn' : 'text-muted'}` : 'sr-only'}>
      {refusal ?? words(note)}
    </span>
  );
}

/**
 * The name, large, with the few things done to the whole of it at the end of its line: undo, cancel and save. Until
 * a name is written the question's own words stand in the field as an offer, and are saved with it.
 */
function Head({ draft, cancelTo, crumbs, refusal, waits = false, failure, beside }: EditorHeaderProps) {
  const words = useSubjectText();
  const { form, setForm, status, save, builder } = draft;
  return (
    <div className="relative flex flex-col gap-y-1 px-6 pt-3 max-phone:px-4 max-phone:pt-2.5">
      {crumbs !== undefined && <Breadcrumbs items={crumbs} />}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <h1 className="sr-only">{draft.name === '' ? words('widgets.new_title') : draft.name}</h1>
        <input
          value={form.title}
          onChange={(event) => setForm({ ...form, title: event.target.value })}
          aria-label={words('widgets.name')}
          placeholder={builder.name === '' ? words('widgets.name') : builder.name}
          className="min-h-12 min-w-11 flex-[1_1_13.75rem] border-b border-seam-strong bg-transparent text-headline font-bold text-ellipsis text-ink placeholder:text-muted hover:border-ink-2 focus:border-ink focus:shadow-[0_1px_0_var(--color-ink)] focus:outline-none"
        />
        <div className="flex items-center gap-1 max-phone:w-full">
          {builder.active && <HistoryButtons builder={builder} />}
          <Cancel to={cancelTo} />
          <Button
            type="submit"
            variant={status.primary === 'save' && !waits ? 'primary' : 'secondary'}
            disabled={status.saveDisabled || save.pending}
            className={`ms-1 max-phone:ms-auto ${HEADER_ACTION}`}
          >
            {save.pending ? t('form.saving') : words('widgets.save')}
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {beside}
        <Note draft={draft} refusal={refusal} />
        {failure === undefined ? <RequestError error={save.error} /> : failure}
      </div>
    </div>
  );
}

/** The editor's head: the name and what is done to the whole of it, or on the start page the way back alone. */
export function EditorHeader(props: EditorHeaderProps) {
  const { def } = props.draft.builder;
  return def !== null && !hasTable(def) ? <StartActions draft={props.draft} cancelTo={props.cancelTo} /> : <Head {...props} />;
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

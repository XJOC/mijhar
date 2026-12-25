import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { Breadcrumbs, type Crumb } from '../../components/Breadcrumbs';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { RECOVERY_ACTION } from '../../components/ErrorState';
import { RequestError } from '../../components/form';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { hasTable } from '../builder/defOps';
import { useStepsFace } from '../builder/stepsFace';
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

// On the line of the save, so that nothing under the name moves as the note comes and goes. It asks for little room,
// or a tablet would send the save to a line of its own.
const NOTE_PLACE =
  'min-w-0 max-w-[38ch] flex-[1_1_10rem] text-end text-control text-pretty wrap-anywhere max-phone:order-last max-phone:max-w-none max-phone:basis-full max-phone:text-start';

function Cancel({ to }: { to: string }) {
  return (
    <Link to={to} className={`${LINE_ACTION} ${HEADER_ACTION}`}>
      {t('action.cancel')}
    </Link>
  );
}

/** Before a table is chosen there is nothing to name or save: only the way back. */
function StartActions({ draft, cancelTo }: Pick<EditorHeaderProps, 'draft' | 'cancelTo'>) {
  return (
    <div className="flex items-center gap-1">
      <HistoryButtons builder={draft.builder} />
      <Cancel to={cancelTo} />
    </div>
  );
}

/** What stands between the person and the save, said beside it. A screen reader hears it also when nothing does. */
function Note({ draft, refusal }: Pick<EditorHeaderProps, 'draft' | 'refusal'>) {
  const words = useSubjectText();
  const { note, noteWarn, saveDisabled } = draft.status;
  // Nothing is at risk before the first change, so nothing warns then.
  const warn = refusal !== undefined || (noteWarn && draft.dirty);
  return (
    <span role="status" className={warn || saveDisabled ? `${NOTE_PLACE} ${warn ? 'text-warn' : 'text-muted'}` : 'sr-only'}>
      {refusal ?? words(note)}
    </span>
  );
}

/**
 * The name as a heading that can be written in: as wide as its words, with a pencil after them. Until one is written
 * the question's own words stand there as an offer, and are saved with it.
 */
function Name({ draft: { form, setForm, builder } }: Pick<EditorHeaderProps, 'draft'>) {
  const words = useSubjectText();
  const offer = builder.name === '' ? words('widgets.name') : builder.name;
  return (
    <div className="min-w-0 flex-[1_1_13.75rem]">
      <label className="group/name inline-flex max-w-full items-center gap-2 text-headline font-bold">
        <input
          value={form.title}
          onChange={(event) => setForm({ ...form, title: event.target.value })}
          aria-label={words('widgets.name')}
          placeholder={offer}
          // For a browser that cannot fit a field to its words.
          size={(form.title === '' ? offer : form.title).length + 1}
          className="field-sizing-content min-h-12 min-w-11 max-w-full border-b border-transparent bg-transparent text-ellipsis text-ink placeholder:text-ink-2 hover:border-seam-strong focus:border-ink focus:shadow-[0_1px_0_var(--color-ink)] focus:outline-none"
        />
        <Icon name="edit" size={18} className="shrink-0 text-muted group-focus-within/name:invisible" />
      </label>
    </div>
  );
}

/** The name, with the few things done to the whole of what is edited at the end of its line: undo, cancel and save. */
function Head({ draft, cancelTo, crumbs, refusal, waits = false, failure, beside }: EditorHeaderProps) {
  const words = useSubjectText();
  const { status, save, builder } = draft;
  const leads = status.primary === 'save' && !waits;
  const steps = useStepsFace();
  return (
    <div className="relative flex flex-col gap-y-1 px-6 pt-3 max-phone:px-3.5 max-phone:pt-2.5">
      {crumbs !== undefined && <Breadcrumbs items={crumbs} />}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <h1 className="sr-only">{draft.name === '' ? words('widgets.new_title') : draft.name}</h1>
        <Name draft={draft} />
        <Note draft={draft} refusal={refusal} />
        <div className="flex items-center gap-1 max-phone:w-full">
          {builder.active && <HistoryButtons builder={builder} />}
          <Cancel to={cancelTo} />
          <Button
            type="submit"
            variant={leads && !steps ? 'primary' : 'secondary'}
            disabled={status.saveDisabled || save.pending}
            className={`ms-1 max-phone:ms-auto ${HEADER_ACTION}`}
          >
            {save.pending ? t('form.saving') : words('widgets.save')}
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 empty:hidden">
        {beside}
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

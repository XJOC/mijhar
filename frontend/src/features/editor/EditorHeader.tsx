import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { Breadcrumbs, type Crumb } from '../../components/Breadcrumbs';
import { Button, buttonClass } from '../../components/Button';
import { RECOVERY_ACTION } from '../../components/ErrorState';
import { RequestError } from '../../components/form';
import { t } from '../../i18n';
import { useSubjectText } from '../questions/words';

export interface EditorHeaderProps {
  /** Where what is being edited lives. */
  crumbs: Crumb[];
  /** Where cancel goes. */
  cancelTo: string;
  title: string;
  onTitle: (title: string) => void;
  note: string;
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

const HEADER_ACTION = `${RECOVERY_ACTION} min-h-11! min-w-11`;

// Keep actions in reading order: a sticky row can cover focused controls when its message wraps.
export function EditorHeader(props: EditorHeaderProps) {
  const words = useSubjectText();
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_fit-content(60%)] items-end gap-6 border-b border-seam px-6 pt-2.5 pb-3 max-phone:contents">
      <div className="min-w-0 wrap-anywhere max-phone:border-b max-phone:border-seam max-phone:px-3.5 max-phone:py-3
        [&_nav_a]:flex [&_nav_a]:min-h-11 [&_nav_a]:min-w-11 [&_nav_a]:items-center [&_nav_a]:justify-center [&_nav_a]:text-control
        [&_nav_button]:min-h-11 [&_nav_button]:min-w-11">
        <Breadcrumbs items={props.crumbs} />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 [&>label]:h-auto [&_select]:min-h-11 [&_select]:min-w-11">
          <input
            value={props.title}
            onChange={(event) => props.onTitle(event.target.value)}
            aria-label={words('widgets.name')}
            placeholder={words('widgets.name')}
            className="mt-0.5 block min-h-11 w-full min-w-11 max-w-140 border-b border-dashed border-transparent bg-transparent pb-0.5 text-headline font-semibold text-ink placeholder:text-muted hover:border-seam-strong focus:border-solid focus:border-accent focus:outline-none"
          />
          {props.beside}
        </div>
        {props.under}
      </div>
      <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 max-phone:border-b max-phone:border-seam-strong max-phone:bg-panel max-phone:px-3.5 max-phone:py-2.5">
        <div className="flex min-w-0 flex-auto flex-col gap-1 wrap-anywhere max-phone:basis-36">
          <span role="status" className={`text-control ${props.noteWarn ? 'text-warn' : 'text-muted'}`}>
            {props.note}
          </span>
          {props.errorLine ?? <RequestError error={props.saveError} />}
        </div>
        <div className="flex max-w-full flex-wrap justify-end gap-2">
          <Link to={props.cancelTo} className={`${buttonClass()} ${HEADER_ACTION} no-underline`}>
            {t('action.cancel')}
          </Link>
          <Button
            type="submit"
            variant={props.savePrimary ? 'primary' : 'secondary'}
            disabled={props.saveDisabled || props.saving}
            className={HEADER_ACTION}
          >
            {props.saving ? t('form.saving') : words('widgets.save')}
          </Button>
        </div>
      </div>
    </div>
  );
}

import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { Breadcrumbs, type Crumb } from '../../components/Breadcrumbs';
import { Button, buttonClass } from '../../components/Button';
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

// Keep actions in reading order: a sticky row can cover focused controls when its message wraps.
export function EditorHeader(props: EditorHeaderProps) {
  const words = useSubjectText();
  return (
    <div className="flex items-end justify-between gap-6 border-b border-seam px-6 pt-2.5 pb-3 max-phone:contents">
      <div className="min-w-0 flex-1 max-phone:flex-none max-phone:border-b max-phone:border-seam max-phone:px-3.5 max-phone:py-3">
        <Breadcrumbs items={props.crumbs} />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <input
            value={props.title}
            onChange={(event) => props.onTitle(event.target.value)}
            aria-label={words('widgets.name')}
            placeholder={words('widgets.name')}
            className="mt-0.5 block w-full max-w-140 border-b border-dashed border-transparent bg-transparent pb-0.5 text-headline font-semibold text-ink placeholder:text-muted hover:border-seam-strong focus:border-solid focus:border-accent focus:outline-none"
          />
          {props.beside}
        </div>
        {props.under}
      </div>
      <div className="flex items-center gap-2 max-phone:flex-wrap max-phone:justify-end max-phone:border-b max-phone:border-seam-strong max-phone:bg-panel max-phone:px-3.5 max-phone:py-2.5">
        <span role="status" className={`me-1.5 text-label max-phone:min-w-0 max-phone:flex-1 max-phone:basis-24 max-phone:wrap-anywhere ${props.noteWarn ? 'text-warn' : 'text-muted'}`}>
          {props.note}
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

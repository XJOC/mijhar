import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { Breadcrumbs, type Crumb } from '../../components/Breadcrumbs';
import { Button, buttonClass } from '../../components/Button';
import { RequestError } from '../../components/form';
import { t } from '../../i18n';
import { useDashboardCrumbs } from '../workspace/useDashboardCrumbs';

interface EditorHeaderProps {
  dashboardId: number;
  dashboardTitle: string;
  /** Where cancel and a saved card go: the dashboard's editor. */
  backTo: string;
  title: string;
  onTitle: (title: string) => void;
  note: string;
  /** The note turns warn while the preview needs a run. */
  noteWarn: boolean;
  savePrimary: boolean;
  saveDisabled: boolean;
  saving: boolean;
  saveError: unknown;
  /** A card that is not on a dashboard yet shows where it came from instead of the dashboard's place. */
  crumbs?: Crumb[];
  /** Where cancel goes when it is not `backTo`. */
  cancelTo?: string;
  /** Beside the title: the select that puts a new card on a dashboard. */
  dashboardPick?: ReactNode;
}

/**
 * The breadcrumb, the card title edited in place, and the save row. On phones
 * the save row is a bar fixed to the bottom of the screen (DESIGN.md, Card editor).
 */
export function EditorHeader(props: EditorHeaderProps) {
  // The project is in the top bar already; the folder and the dashboard say where the card lives.
  const folder = useDashboardCrumbs(props.dashboardId).slice(-1);
  return (
    <div className="flex items-end justify-between gap-6 border-b border-seam px-6 pt-2.5 pb-3 max-phone:px-3.5 max-phone:py-3">
      <div className="min-w-0 flex-1">
        <Breadcrumbs items={props.crumbs ?? [...folder, { label: props.dashboardTitle, to: props.backTo }]} />
        <div className="flex flex-wrap items-center gap-x-3">
          <input
            value={props.title}
            onChange={(event) => props.onTitle(event.target.value)}
            aria-label={t('widgets.name')}
            placeholder={t('widgets.name')}
            className="mt-0.5 block w-full max-w-140 border-b border-dashed border-transparent bg-transparent pb-0.5 text-headline font-semibold text-ink placeholder:text-muted hover:border-seam-strong focus:border-solid focus:border-accent focus:outline-none"
          />
          {props.dashboardPick}
        </div>
      </div>
      <div className="flex items-center gap-2 max-phone:fixed max-phone:start-0 max-phone:end-0 max-phone:bottom-0 max-phone:z-12 max-phone:border-t max-phone:border-seam-strong max-phone:bg-panel max-phone:px-3.5 max-phone:py-2.5">
        <span role="status" className={`me-1.5 text-label max-phone:flex-1 ${props.noteWarn ? 'text-warn' : 'text-muted'}`}>
          {props.note}
        </span>
        <RequestError error={props.saveError} />
        <Link to={props.cancelTo ?? props.backTo} className={`${buttonClass()} no-underline max-phone:h-10`}>
          {t('action.cancel')}
        </Link>
        <Button
          type="submit"
          variant={props.savePrimary ? 'primary' : 'secondary'}
          disabled={props.saveDisabled || props.saving}
          className="max-phone:h-10"
        >
          {props.saving ? t('form.saving') : t('widgets.save')}
        </Button>
      </div>
    </div>
  );
}

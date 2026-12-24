/* The title row, the toolbar, the failure banner and the phone's bottom bar of arrange mode. */
import { Link } from 'react-router';

import { errorMessage } from '../../../api/errors';
import type { DashboardView, Tab } from '../../../api/types';
import { Breadcrumbs } from '../../../components/Breadcrumbs';
import { Button, buttonClass } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';
import { CardSizeSelects } from '../../editor/SizeSelect';
import { useDashboardCrumbs } from '../../workspace/useDashboardCrumbs';
import type { Box, Patch } from './placement';
import { changeNote } from './words';
import type { SaveState } from './useSaveArrangement';

export interface ChromeProps {
  save: SaveState;
  changes: number;
  canUndo: boolean;
  onUndo: () => void;
  onSave: () => void;
  onCancel: () => void;
}

function note({ save, changes }: Pick<ChromeProps, 'save' | 'changes'>): string {
  if (save.pending) {
    return t('arrange.saving_note');
  }
  return save.error === null ? changeNote(changes) : t('arrange.failed_note');
}

function SaveButtons({ save, changes, onSave, onCancel, size = '' }: ChromeProps & { size?: string }) {
  const ready = changes > 0 && !save.pending;
  return (
    <>
      <Button className={size} disabled={save.pending} onClick={onCancel}>
        {t('action.cancel')}
      </Button>
      <Button className={size} variant={ready ? 'primary' : 'secondary'} disabled={!ready} onClick={onSave}>
        {save.pending ? t('form.saving') : t('arrange.save')}
      </Button>
    </>
  );
}

export function ArrangeTitle({ dashboard, tab, ...chrome }: ChromeProps & { dashboard: DashboardView; tab: Tab | null }) {
  const crumbs = useDashboardCrumbs(dashboard.id);
  return (
    <>
      <Breadcrumbs items={crumbs} />
      <div className="mt-2 flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
        <h1 className="text-board-title font-bold text-balance max-phone:text-headline">
          {/* A real space: without one the title's last letter joins the mode's first. */}
          {dashboard.title}{' '}
          <span className="ms-1.5 text-label font-normal text-muted">{tab === null ? t('arrange.menu') : t('arrange.mode_tab').replace('{name}', tab.name)}</span>
        </h1>
        <div className="flex items-center gap-2 max-phone:hidden">
          <span role="status" className="me-1 text-label text-muted">
            {note(chrome)}
          </span>
          <SaveButtons {...chrome} />
        </div>
      </div>
      <p className="mt-1 hidden text-label text-muted max-phone:block">{t('arrange.phone_hint')}</p>
    </>
  );
}

function UndoIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="rtl:-scale-x-100">
      <path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </svg>
  );
}

function UndoButton({ canUndo, onUndo }: Pick<ChromeProps, 'canUndo' | 'onUndo'>) {
  return (
    <Button disabled={!canUndo} onClick={onUndo}>
      <UndoIcon />
      {t('arrange.undo')}
    </Button>
  );
}

interface InlineToolbarProps extends Pick<ChromeProps, 'canUndo' | 'onUndo'> {
  selected: Box | undefined;
  onSize: (id: number, patch: Patch) => void;
  locked: boolean;
}

/** The board keeps its full width. Selecting a card replaces the hint with its sizes. */
export function InlineToolbar({ selected, onSize, locked, canUndo, onUndo }: InlineToolbarProps) {
  return (
    <div role="group" aria-label={t('arrange.menu')} className="mt-3.5 mb-3.5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-seam bg-panel px-3 py-2 max-phone:hidden">
      <UndoButton canUndo={canUndo} onUndo={onUndo} />
      {selected === undefined || selected.heading ? (
        <span className="text-label text-muted">{t(selected === undefined ? 'arrange.hint' : 'arrange.heading_note')}</span>
      ) : (
        <CardSizeSelects
          width={selected.width}
          height={selected.height}
          disabled={locked}
          onChange={(change) => onSize(selected.id, change)}
        />
      )}
    </div>
  );
}

const VIEW =
  'h-option rounded-sm px-2.5 text-label text-muted transition-colors duration-150 ease-standard hover:text-ink aria-pressed:bg-panel-2 aria-pressed:font-medium aria-pressed:text-ink aria-pressed:shadow-[inset_0_0_0_1px_var(--color-seam-strong)]';

/** Where the filter bar was: the two views of the board, and undo. */
export function ArrangeToolbar({ plan, onPlan, canUndo, onUndo }: { plan: boolean; onPlan: (plan: boolean) => void; canUndo: boolean; onUndo: () => void }) {
  return (
    <div role="toolbar" aria-label={t('arrange.menu')} className="mt-4.5 mb-3.5 flex flex-wrap items-center gap-x-2.5 gap-y-2 max-phone:hidden">
      <div role="group" aria-label={t('arrange.view')} className="inline-flex gap-0.5 rounded-md border border-seam bg-panel p-0.75">
        <button type="button" aria-pressed={!plan} onClick={() => onPlan(false)} className={VIEW}>
          {t('arrange.view_data')}
        </button>
        <button type="button" aria-pressed={plan} onClick={() => onPlan(true)} className={VIEW}>
          {t('arrange.view_plan')}
        </button>
      </div>
      <UndoButton canUndo={canUndo} onUndo={onUndo} />
      <span className="ms-auto text-label text-muted max-sheet:hidden">{t('arrange.hint')}</span>
    </div>
  );
}

/** Why the save did not happen, with the way on. The mode and every change stay. */
export function SaveBanner({ save, onRetry }: { save: SaveState; onRetry: () => void }) {
  if (save.error === null) {
    return null;
  }
  return (
    <div role="alert" className="mb-3.5 flex flex-wrap items-center gap-2.5 rounded-md border border-down/55 bg-down/8 px-3 py-2.5 max-phone:mt-3">
      <Icon name="warn" className="text-down" />
      <p className="min-w-0 flex-1 text-control">{save.conflict ? t('arrange.conflict') : `${t('arrange.failed')} ${errorMessage(save.error)}`}</p>
      <Button onClick={save.conflict ? save.reload : onRetry}>{save.conflict ? t('arrange.reload') : t('action.retry')}</Button>
    </div>
  );
}

export function EmptyArrange({ dashboard, tab }: { dashboard: DashboardView; tab: Tab | null }) {
  const to = `/dashboards/${String(dashboard.id)}/cards/new${tab === null ? '' : `?tab=${String(tab.id)}`}`;
  return (
    <div className="mt-3.5 mb-3.5 flex flex-col items-start gap-3 rounded-md border border-seam bg-panel p-4">
      <p className="max-w-[52ch] text-control text-ink-2">{tab === null ? t('arrange.empty') : t('arrange.empty_tab')}</p>
      <Link to={to} className={`${buttonClass()} no-underline`}>
        <Icon name="plus" size={16} />
        {t('widgets.new_title')}
      </Link>
    </div>
  );
}

/** The phone's actions, stuck to the bottom of the screen. */
export function BottomBar(chrome: ChromeProps) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-12 hidden items-center gap-2 border-t border-seam-strong bg-panel px-3.5 py-2.5 max-phone:flex max-[360px]:flex-wrap max-[360px]:justify-end">
      <span className="min-w-0 flex-1 text-label text-muted max-[360px]:basis-full">{note(chrome)}</span>
      <Button aria-label={t('arrange.undo')} title={t('arrange.undo')} disabled={!chrome.canUndo} onClick={chrome.onUndo} className="size-10">
        <UndoIcon />
      </Button>
      <SaveButtons {...chrome} size="h-10" />
    </div>
  );
}

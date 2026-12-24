import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { Breadcrumbs } from '../../components/Breadcrumbs';
import { Button, buttonClass } from '../../components/Button';
import { t } from '../../i18n';
import { PAGE_END } from '../workspace/shell';
import type { Part } from './alerts/alertSentence';
import { SentenceView } from './alerts/SentenceView';

/** The one line that says why Save is off, or what just happened: a test sent, a save failed. */
export interface EditorNote {
  tone: 'ok' | 'problem' | 'plain';
  text: string;
}

export interface EditorActions {
  note: EditorNote;
  cancelTo: string;
  canSave: boolean;
  saving: boolean;
  saveLabel: string;
  onSave: () => void;
}

interface EditorHeaderProps extends EditorActions {
  /** The list the editor came from, at the head of the trail. */
  list: { label: string; to: string };
  title: string;
  sentence: readonly Part[];
}

/**
 * The frame of both mail editors. Its parts turn into tabs by its own width, not the screen's: the sidebar takes a tablet's
 * second column. Under a finger, on a phone or a tablet, every field and button in it is 44px tall. A field reached with Tab
 * stops above the bottom bar, not behind it.
 */
export function EditorShell({ children }: { children: ReactNode }) {
  return (
    <div className="@container flex min-h-full flex-col [&_form_:is(input,select,textarea,button)]:scroll-mb-36 pointer-coarse:[--spacing-control:44px] pointer-coarse:[--spacing-field:44px] pointer-coarse:[--spacing-option:44px]">
      {children}
    </div>
  );
}

const NOTE_TONE = { ok: 'text-up', problem: 'text-ink-2', plain: 'text-muted' } as const;

/** The breadcrumb back to the list, the title, the live sentence, and at the end the note, "إلغاء" and save. */
export function EditorHeader({ list, title, sentence, note, cancelTo, canSave, saving, saveLabel, onSave }: EditorHeaderProps) {
  return (
    <header className="flex flex-col gap-2 pb-5">
      <Breadcrumbs items={[list, { label: title }]} />
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 max-w-[70ch] flex-col gap-1.5">
          <h1 className="page-title">{title}</h1>
          <SentenceView parts={sentence} live />
        </div>
        <div className="flex flex-wrap items-center gap-2.5 @max-2xl:hidden">
          <span role="status" className={`max-w-72 text-label text-pretty ${NOTE_TONE[note.tone]}`}>
            {note.text}
          </span>
          <Link to={cancelTo} className={`${buttonClass()} no-underline`}>
            {t('action.cancel')}
          </Link>
          <Button variant="primary" disabled={!canSave || saving} onClick={onSave}>
            {saving ? t('form.saving') : saveLabel}
          </Button>
        </div>
      </div>
    </header>
  );
}

/** A narrow editor's sticky bottom bar: the note, "إلغاء" and save stay in reach under the long form. */
export function EditorBar({ note, cancelTo, canSave, saving, saveLabel, onSave }: EditorActions) {
  return (
    <div className={`${PAGE_END} z-10 mt-4 hidden flex-col gap-2 border-t border-seam bg-bg py-3 @max-2xl:flex`}>
      <span role="status" className={`text-label text-pretty ${NOTE_TONE[note.tone]}`}>
        {note.text}
      </span>
      <div className="flex gap-2">
        <Link to={cancelTo} className={`${buttonClass()} no-underline`}>
          {t('action.cancel')}
        </Link>
        <Button variant="primary" className="flex-1" disabled={!canSave || saving} onClick={onSave}>
          {saving ? t('form.saving') : saveLabel}
        </Button>
      </div>
    </div>
  );
}

export type EditorTab = 'settings' | 'preview';

interface EditorBodyProps {
  tab: EditorTab;
  settings: ReactNode;
  preview: ReactNode;
}

/**
 * The settings on their card, and what they make beside them on the ground. The form is the longer of the two, so
 * the preview stays in view and scrolls on its own. A narrow editor shows the one its tab names.
 */
export function EditorBody({ tab, settings, preview }: EditorBodyProps) {
  return (
    <div className="grid flex-1 grid-cols-[25rem_minmax(0,1fr)] items-start gap-6 max-sheet:grid-cols-[21.25rem_minmax(0,1fr)] max-sheet:gap-5 @max-2xl:block">
      <form onSubmit={(event) => event.preventDefault()} className={`rounded-sheet bg-panel ${tab === 'settings' ? '' : '@max-2xl:hidden'}`}>
        {settings}
      </form>
      {/* The pixel around it keeps a focus ring at its edge from being cut by the scroll. */}
      <div className={`flex min-w-0 flex-col gap-4 @2xl:sticky @2xl:top-0 @2xl:-m-1 @2xl:max-h-[calc(100dvh-var(--spacing-topbar))] @2xl:overflow-auto @2xl:p-1 ${tab === 'preview' ? '' : '@max-2xl:hidden'}`}>
        {preview}
      </div>
    </div>
  );
}

/** A narrow editor's "الإعداد | المعاينة" under the header. */
export function EditorTabs({ label, tab, onTab }: { label: string; tab: EditorTab; onTab: (tab: EditorTab) => void }) {
  return (
    <div role="tablist" aria-label={label} className="hidden gap-1 pb-4 @max-2xl:flex">
      {(['settings', 'preview'] as const).map((id) => (
        <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => onTab(id)} className="h-control flex-1 rounded-md text-control text-ink-2 hover:bg-nav-hover aria-selected:bg-nav-on aria-selected:font-medium aria-selected:text-ink">
          {t(id === 'settings' ? 'alert.tab_settings' : 'alert.tab_preview')}
        </button>
      ))}
    </div>
  );
}

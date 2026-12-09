import { Link } from 'react-router';

import { Breadcrumbs } from '../../../components/Breadcrumbs';
import { Button, buttonClass } from '../../../components/Button';
import { t } from '../../../i18n';
import { SentenceView } from './SentenceView';
import type { Part } from './alertSentence';

interface AlertEditorHeaderProps {
  title: string;
  sentence: readonly Part[];
  /** The one line that says why Save is off, or what just happened: a test sent, a save failed. */
  note: { tone: 'ok' | 'problem' | 'plain'; text: string };
  cancelTo: string;
  canSave: boolean;
  saving: boolean;
  onSave: () => void;
}

const NOTE_TONE = { ok: 'text-up', problem: 'text-ink-2', plain: 'text-muted' } as const;

/** The breadcrumb back to the list, the title, the live sentence, and at the end the note, "إلغاء" and "حفظ التنبيه". */
export function AlertEditorHeader({ title, sentence, note, cancelTo, canSave, saving, onSave }: AlertEditorHeaderProps) {
  return (
    <header className="flex flex-col gap-2 border-b border-seam px-5 py-4 max-phone:px-4">
      <Breadcrumbs items={[{ label: t('alert.title'), to: '/settings/alerts' }, { label: title }]} />
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 max-w-[70ch] flex-col gap-1.5">
          <h1 className="text-headline font-semibold text-pretty">{title}</h1>
          <SentenceView parts={sentence} live />
        </div>
        <div className="flex flex-wrap items-center gap-2.5 max-phone:hidden">
          <span role="status" className={`max-w-72 text-label text-pretty ${NOTE_TONE[note.tone]}`}>
            {note.text}
          </span>
          <Link to={cancelTo} className={`${buttonClass()} no-underline`}>
            {t('action.cancel')}
          </Link>
          <Button variant="primary" disabled={!canSave || saving} onClick={onSave}>
            {saving ? t('form.saving') : t('alert.save')}
          </Button>
        </div>
      </div>
    </header>
  );
}

/** A phone's sticky bottom bar: the note, "إلغاء" and "حفظ التنبيه" stay in reach under the long form. */
export function AlertEditorBar({ note, cancelTo, canSave, saving, onSave }: Omit<AlertEditorHeaderProps, 'title' | 'sentence'>) {
  return (
    <div className="sticky bottom-0 z-10 hidden flex-col gap-2 border-t border-seam bg-bg px-4 py-3 max-phone:flex">
      <span role="status" className={`text-label text-pretty ${NOTE_TONE[note.tone]}`}>
        {note.text}
      </span>
      <div className="flex gap-2">
        <Link to={cancelTo} className={`${buttonClass()} no-underline`}>
          {t('action.cancel')}
        </Link>
        <Button variant="primary" className="flex-1" disabled={!canSave || saving} onClick={onSave}>
          {saving ? t('form.saving') : t('alert.save')}
        </Button>
      </div>
    </div>
  );
}

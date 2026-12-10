import { Button } from '../../../components/Button';
import { ShowColumnButton } from '../../../components/ShowColumnButton';
import { t } from '../../../i18n';

export interface SaveNote {
  tone: 'muted' | 'warn' | 'bad';
  text: string;
}

const TONES = { muted: 'text-muted', warn: 'text-warn', bad: 'text-down' } as const;

const OFF = 'aria-disabled:cursor-default aria-disabled:border-seam aria-disabled:text-muted aria-disabled:hover:bg-transparent';

export function noteOf(state: { busy: boolean; blocked: string | null; dirty: boolean; justSaved: boolean; isDefault: boolean }): SaveNote {
  const { busy, blocked, dirty, justSaved, isDefault } = state;
  if (busy) {
    return { tone: 'muted', text: t('identity.note_busy') };
  }
  if (dirty) {
    return blocked === null ? { tone: 'warn', text: t('identity.note_dirty') } : { tone: 'bad', text: blocked };
  }
  if (justSaved) {
    return { tone: 'muted', text: t('identity.note_saved_now') };
  }
  return { tone: 'muted', text: t(isDefault ? 'identity.note_default' : 'identity.note_saved') };
}

interface PageHeadProps {
  note: SaveNote;
  busy: boolean;
  canSave: boolean;
  canCancel: boolean;
  onSave: () => void;
  onCancel: () => void;
  onPreview: () => void;
}

/** The note and the buttons: at the end of the header, and on a phone a bar fixed to the bottom. */
function Actions({ note, busy, canSave, canCancel, onSave, onCancel, onPreview }: PageHeadProps) {
  return (
    <div className="flex items-center gap-2 max-phone:fixed max-phone:inset-x-0 max-phone:bottom-0 max-phone:z-10 max-phone:flex-wrap max-phone:gap-y-1.5 max-phone:border-t max-phone:border-seam-strong max-phone:bg-panel max-phone:px-3.5 max-phone:pt-2 max-phone:pb-2.5">
      <span role="status" className={`me-1.5 text-label max-phone:me-0 max-phone:basis-full max-phone:truncate ${TONES[note.tone]}`}>
        {note.text}
      </span>
      <Button onClick={onPreview} className="hidden! max-phone:inline-flex! max-phone:h-10 max-phone:flex-1">
        {t('identity.preview_open')}
      </Button>
      <Button aria-disabled={!canCancel} onClick={() => canCancel && onCancel()} className={`max-phone:h-10 max-phone:flex-1 ${OFF}`}>
        {t('action.cancel')}
      </Button>
      {/* The one primary action, and only while there is something to save and nothing refused. */}
      <Button variant={canSave ? 'primary' : 'secondary'} aria-disabled={!canSave} onClick={() => canSave && onSave()} className={`max-phone:h-10 max-phone:flex-[1.6] ${canSave ? '' : OFF}`}>
        {t(busy ? 'identity.saving' : 'identity.save')}
      </Button>
    </div>
  );
}

/** The headline with no label above it: the settings menu beside it already names "الإعدادات". */
export function PageHead(props: PageHeadProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-seam px-6 pt-4 pb-3.5 max-phone:px-3.5 max-phone:py-3.5">
      <div className="flex min-w-0 items-start gap-2">
        <ShowColumnButton />
        <div className="min-w-0">
          <h1 className="text-headline font-semibold text-balance">{t('identity.title')}</h1>
          <p className="mt-0.5 text-control text-muted text-pretty">{t('identity.desc')}</p>
        </div>
      </div>
      <Actions {...props} />
    </div>
  );
}

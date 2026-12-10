import { useEffect, useRef, useState, type RefObject } from 'react';

import type { Layout } from '../../../api/types';
import { IconButton } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { t, type MessageKey } from '../../../i18n';
import { Segmented } from '../../editor/Segmented';
import type { ThemeName } from '../../identity/derive';
import type { Draft, Verdict } from './draft';
import { PreviewFrame, type PreviewView } from './PreviewFrame';

type Mode = 'both' | ThemeName;

const VIEWS: readonly PreviewView[] = ['board', 'login'];
const MODES: readonly Mode[] = ['both', 'dark', 'light'];

const VIEW_WORDS: Record<PreviewView, MessageKey> = { board: 'identity.preview_board', login: 'identity.preview_login' };
const MODE_WORDS: Record<Mode, MessageKey> = { both: 'identity.preview_both', dark: 'theme.dark', light: 'theme.light' };

interface StageProps {
  draft: Draft;
  /** The card shape the sample board is drawn in. */
  layout: Layout;
  verdict: Verdict;
  faded: boolean;
  initial: string;
  /** The phone's bottom sheet; wider screens always show the stage. */
  open: boolean;
  onClose: () => void;
}

/** What the caption above a frame adds to the theme's name. */
function captions(theme: ThemeName, { draft, verdict, faded }: Pick<StageProps, 'draft' | 'verdict' | 'faded'>) {
  const moved = verdict.tokens !== null && verdict.tokens[theme].accent !== draft.primary;
  return {
    notes: [
      verdict.primary === null ? null : t('identity.preview_default_color'),
      moved ? t(theme === 'dark' ? 'identity.preview_lighter' : 'identity.preview_darker') : null,
    ].filter((note) => note !== null),
    warning: theme === 'dark' && faded && draft.dark === null ? t('identity.preview_faded') : null,
  };
}

function Figure({ theme, view, ...props }: StageProps & { theme: ThemeName; view: PreviewView }) {
  const { notes, warning } = captions(theme, props);
  return (
    <figure className="flex min-w-0 flex-col gap-1.5 max-phone:w-full max-phone:shrink-0 max-phone:snap-start">
      <figcaption className="flex flex-wrap items-center gap-x-2 text-label-small text-muted">
        <span className="font-medium text-ink-2">{t(theme === 'dark' ? 'theme.dark' : 'theme.light')}</span>
        {notes.map((note) => (
          <span key={note}>{note}</span>
        ))}
        {warning !== null && <span className="text-warn">{warning}</span>}
      </figcaption>
      <PreviewFrame theme={theme} view={view} draft={props.draft} layout={props.layout} verdict={props.verdict} initial={props.initial} />
    </figure>
  );
}

/** While the phone's sheet is up, focus is in it and Escape closes it; closing hands focus back. */
function useSheet(sheet: RefObject<HTMLElement | null>, open: boolean) {
  useEffect(() => {
    if (!open) {
      return;
    }
    const before = document.activeElement;
    sheet.current?.querySelector('button')?.focus();
    return () => {
      if (before instanceof HTMLElement) {
        before.focus();
      }
    };
  }, [sheet, open]);
}

function useEscape(active: boolean, onEscape: () => void) {
  useEffect(() => {
    if (!active) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onEscape();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [active, onEscape]);
}

const STAGE =
  'flex min-h-0 min-w-0 flex-col gap-3 overflow-auto px-6 pt-3.5 pb-6 max-sheet:px-4.5 max-phone:fixed max-phone:inset-x-0 max-phone:bottom-0 max-phone:z-30 max-phone:max-h-[82dvh] max-phone:rounded-t-sheet max-phone:border-t max-phone:border-seam-strong max-phone:bg-panel max-phone:px-3.5 max-phone:pt-0 max-phone:pb-4.5';

// Opening shows it at once, so focus can enter; closing hides it only after it has slid away.
const SHEET_OPEN = 'max-phone:visible max-phone:translate-y-0 max-phone:[transition:translate_240ms_var(--ease-standard)]';
const SHEET_CLOSED = 'max-phone:invisible max-phone:translate-y-full max-phone:[transition:translate_240ms_var(--ease-standard),visibility_0s_linear_240ms]';

const ONE = 'grid grid-cols-[minmax(0,620px)] justify-center';
const BOTH =
  'grid grid-cols-2 items-start gap-4 max-sheet:grid-cols-1 max-phone:flex max-phone:snap-x max-phone:snap-mandatory max-phone:overflow-x-auto max-phone:overscroll-x-contain max-phone:[scrollbar-width:none]';

/** The grab handle and the title of the phone's sheet. */
function SheetHead({ onClose }: { onClose: () => void }) {
  return (
    <div className="sticky top-0 z-10 hidden items-center justify-between bg-panel pt-4 pb-2 max-phone:flex">
      <span aria-hidden="true" className="absolute start-1/2 top-1.5 -ms-4.5 h-1 w-9 rounded-hair bg-seam-strong" />
      <span className="text-body font-semibold">{t('identity.preview')}</span>
      <IconButton label={t('identity.preview_close')} onClick={onClose}>
        <Icon name="close" />
      </IconButton>
    </div>
  );
}

/** The mirror: the draft as every user would see it, in one theme or both. */
export function PreviewStage(props: StageProps) {
  const { open, onClose } = props;
  const [view, setView] = useState<PreviewView>('board');
  const [mode, setMode] = useState<Mode>('both');
  const themes: readonly ThemeName[] = mode === 'both' ? ['dark', 'light'] : [mode];
  const sheet = useRef<HTMLElement>(null);
  useSheet(sheet, open);
  useEscape(open, onClose);
  return (
    <>
      {open && <div aria-hidden="true" onClick={onClose} className="fixed inset-0 z-25 hidden bg-scrim max-phone:block" />}
      <section ref={sheet} aria-label={t('identity.preview')} className={`${STAGE} ${open ? SHEET_OPEN : SHEET_CLOSED}`}>
        <SheetHead onClose={onClose} />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
          <p className="me-auto text-label text-muted max-sheet:basis-full max-phone:hidden">{t('identity.preview_note')}</p>
          <Segmented hideLabel label={t('identity.preview_page')} value={view} options={VIEWS} optionLabel={(option) => t(VIEW_WORDS[option])} onChange={setView} />
          <Segmented hideLabel label={t('identity.preview_mode')} value={mode} options={MODES} optionLabel={(option) => t(MODE_WORDS[option])} onChange={setMode} />
        </div>
        {mode === 'both' && <p className="hidden text-label-small text-muted max-phone:block">{t('identity.preview_swipe')}</p>}
        <div className={`shrink-0 ${mode === 'both' ? BOTH : ONE}`}>
          {themes.map((theme) => (
            <Figure key={theme} {...props} theme={theme} view={view} />
          ))}
        </div>
      </section>
    </>
  );
}

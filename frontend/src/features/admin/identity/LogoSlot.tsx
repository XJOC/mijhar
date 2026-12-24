import { useRef, useState, type DragEvent } from 'react';

import { Icon } from '../../../components/icons';
import { t, type MessageKey } from '../../../i18n';
import type { DraftLogo, Slot } from './draft';
import { kilobytes, LOGO_ACCEPT } from './logoFile';
import { themeStyle } from './themeStyle';
import { quietButtonClass } from './ui';

interface LogoSlotProps {
  slot: Slot;
  logo: DraftLogo | null;
  /** A dark logo needs a main one to stand beside. */
  hasLight: boolean;
  /** Deleting the main logo then deletes the dark one with it. */
  hasDark: boolean;
  refused: boolean;
  onPick: (file: File) => void;
  onRemove: () => void;
}

const WORDS: Record<Slot, { choose: MessageKey; replace: MessageKey; remove: MessageKey }> = {
  light: { choose: 'identity.logo_choose_main', replace: 'identity.logo_replace_main', remove: 'identity.logo_delete_main' },
  dark: { choose: 'identity.logo_choose_dark', replace: 'identity.logo_replace_dark', remove: 'identity.logo_delete_dark' },
};

/** What an empty slot means. */
function fallback(slot: Slot, hasLight: boolean): MessageKey {
  if (slot === 'light') {
    return 'identity.logo_fallback_none';
  }
  return hasLight ? 'identity.logo_fallback_dark' : 'identity.logo_fallback_first';
}

/** The thumbnail on the ground of the theme the slot serves. */
function Thumb({ slot, logo }: { slot: Slot; logo: DraftLogo | null }) {
  const ground = slot === 'light' ? 'bg-panel' : 'bg-bg';
  const frame = logo === null ? 'border-dashed text-muted' : '';
  return (
    <span style={themeStyle(slot)} className={`flex h-13 w-18 shrink-0 items-center justify-center rounded-sm border border-seam p-2 ${ground} ${frame}`}>
      {logo === null ? <Icon name="upload" /> : <img src={logo.url} alt="" className="size-full object-contain" />}
    </span>
  );
}

function Details({ logo, hasLight, slot }: { slot: Slot; logo: DraftLogo | null; hasLight: boolean }) {
  if (logo === null) {
    return (
      <>
        <span className="font-medium">{t('identity.logo_drop')}</span>
        <span className="text-label-small text-muted">{t(fallback(slot, hasLight))}</span>
      </>
    );
  }
  const { picked, width, height } = logo;
  const size = `${String(width)} × ${String(height)} px${picked === null ? '' : `, ${String(kilobytes(picked.file.size))} KB`}`;
  return (
    <>
      {picked === null ? (
        <span className="font-medium">{t('identity.logo_saved')}</span>
      ) : (
        <span dir="ltr" className="truncate font-mono text-mono-small rtl:text-end">
          {picked.file.name}
        </span>
      )}
      <span dir="ltr" className="font-figure text-figure-small text-muted rtl:text-end">
        {size}
      </span>
    </>
  );
}

function Actions({ slot, logo, hasLight, hasDark, onChoose, onRemove }: { slot: Slot; logo: DraftLogo | null; hasLight: boolean; hasDark: boolean; onChoose: () => void; onRemove: () => void }) {
  const words = WORDS[slot];
  if (logo === null) {
    const blocked = slot === 'dark' && !hasLight;
    return (
      <button type="button" aria-label={t(words.choose)} aria-disabled={blocked} onClick={() => !blocked && onChoose()} className={quietButtonClass}>
        {t('identity.logo_choose')}
      </button>
    );
  }
  const remove = slot === 'light' && hasDark ? 'identity.logo_delete_both' : words.remove;
  return (
    <>
      <button type="button" aria-label={t(words.replace)} onClick={onChoose} className={quietButtonClass}>
        {t('identity.logo_replace')}
      </button>
      <button type="button" aria-label={t(remove)} onClick={onRemove} className={quietButtonClass}>
        {t('action.delete')}
      </button>
    </>
  );
}

function useDropTarget(onFile: (file: File) => void) {
  const [over, setOver] = useState(false);
  return {
    over,
    onDragOver: (event: DragEvent) => {
      event.preventDefault();
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      setOver(false);
      const file = event.dataTransfer.files[0];
      if (file !== undefined) {
        onFile(file);
      }
    },
  };
}

/** One logo's slot: a drop target with a thumbnail, the file, and replace or delete. */
export function LogoSlot({ slot, logo, hasLight, hasDark, refused, onPick, onRemove }: LogoSlotProps) {
  const input = useRef<HTMLInputElement>(null);
  const take = (file: File) => {
    if (slot === 'light' || hasLight) {
      onPick(file);
    }
  };
  const { over, ...target } = useDropTarget(take);
  const border = over ? 'border-accent bg-accent-wash' : refused ? 'border-down bg-bg' : `bg-bg ${logo === null ? 'border-seam-strong' : 'border-seam'}`;
  return (
    <div {...target} className={`flex min-h-18 items-center gap-3 rounded-md border px-3 py-2.5 transition-colors duration-150 ease-standard ${logo === null ? 'border-dashed' : ''} ${border}`}>
      <Thumb slot={slot} logo={logo} />
      <span className="flex min-w-0 flex-1 flex-col text-label">
        <Details slot={slot} logo={logo} hasLight={hasLight} />
      </span>
      <span className="flex flex-col items-stretch gap-0.5">
        <Actions slot={slot} logo={logo} hasLight={hasLight} hasDark={hasDark} onChoose={() => input.current?.click()} onRemove={onRemove} />
      </span>
      <input
        ref={input}
        type="file"
        accept={LOGO_ACCEPT}
        tabIndex={-1}
        aria-hidden="true"
        data-slot={slot}
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Cleared, so choosing the same file again is still a choice.
          event.target.value = '';
          if (file !== undefined) {
            take(file);
          }
        }}
      />
    </div>
  );
}

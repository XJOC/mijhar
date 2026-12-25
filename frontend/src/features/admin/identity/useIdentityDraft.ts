import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react';

import type { ChartMode, Identity } from '../../../api/identity';
import type { Layout } from '../../../api/types';
import type { Currency } from '../../../components/currency';
import { t } from '../../../i18n';
import { normalizeHex, type Hex } from '../../identity/colorMath';
import { draftOf, judge, restoreEdits, withLayout, without, type Edits, type PickedLogo, type Slot } from './draft';
import { problemText, readLogo } from './logoFile';

export type ColorField = 'primary' | 'second';

type SetEdits = Dispatch<SetStateAction<Edits>>;
export type SlotErrors = Record<Slot, string | null>;

const NO_ERRORS: SlotErrors = { light: null, dark: null };

/** Frees a picked file's object URL once the draft no longer holds it. */
function useRevoked(edit: PickedLogo | 'remove' | undefined) {
  useEffect(() => {
    if (edit === undefined || edit === 'remove') {
      return;
    }
    return () => URL.revokeObjectURL(edit.url);
  }, [edit]);
}

const textKey = (field: ColorField) => (field === 'primary' ? 'primaryText' : 'secondText');

/** The two colour fields: typed text, the native picker, and "إزالة". */
function colorActions(setEdits: SetEdits) {
  return {
    typeColor(field: ColorField, text: string) {
      const hex = normalizeHex(text);
      const value = hex ?? (text.trim() === '' ? null : undefined);
      setEdits((current) => ({ ...current, [textKey(field)]: text, ...(value === undefined ? {} : { [field]: value }) }));
    },
    // A finished or emptied field shows the colour in its written form again.
    leaveColor(field: ColorField) {
      setEdits((current) => {
        const text = current[textKey(field)];
        const done = text !== undefined && (text.trim() === '' || normalizeHex(text) !== null);
        return done ? without(current, [textKey(field)]) : current;
      });
    },
    pickColor(field: ColorField, hex: Hex) {
      setEdits((current) => ({ ...without(current, [textKey(field)]), [field]: hex.toUpperCase() }));
    },
    clearSecond() {
      setEdits((current) => ({ ...without(current, ['secondText']), second: null }));
    },
  };
}

/** The two logo slots. A refused file leaves the slot as it was and says why under it. */
function logoActions(setEdits: SetEdits, setSlotErrors: Dispatch<SetStateAction<SlotErrors>>) {
  return {
    async pickLogo(slot: Slot, file: File) {
      const read = await readLogo(file);
      if ('kind' in read) {
        setSlotErrors((current) => ({ ...current, [slot]: problemText(read) }));
        return;
      }
      setSlotErrors((current) => ({ ...current, [slot]: null }));
      setEdits((current) => ({ ...current, [slot]: read }));
    },
    dropLogo(slot: Slot) {
      setSlotErrors(NO_ERRORS);
      // Deleting the main logo deletes the dark variant with it.
      setEdits((current) => (slot === 'light' ? { ...current, light: 'remove', dark: 'remove' } : { ...current, dark: 'remove' }));
    },
  };
}

/** The edits over the saved identity and card shape, what the draft then is, and what is wrong with it. */
export function useIdentityDraft(saved: Identity, savedLayout: Layout) {
  const [edits, setEdits] = useState<Edits>({});
  const [slotErrors, setSlotErrors] = useState<SlotErrors>(NO_ERRORS);
  useRevoked(edits.light);
  useRevoked(edits.dark);
  const draft = draftOf(saved, edits);

  const clear = useCallback((next: SetStateAction<Edits>) => {
    setSlotErrors(NO_ERRORS);
    setEdits(next);
  }, []);

  return {
    edits,
    draft,
    layout: edits.layout ?? savedLayout,
    verdict: judge(draft, edits),
    slotErrors,
    setSlotError: (slot: Slot, message: string) => setSlotErrors((current) => ({ ...current, [slot]: message })),
    setName: (name: string) => setEdits((current) => ({ ...current, name })),
    setMode: (mode: ChartMode) => setEdits((current) => ({ ...current, mode })),
    setCurrency: (currency: Currency) => setEdits((current) => ({ ...current, currency })),
    setLayout: (layout: Layout) => setEdits((current) => withLayout(current, layout, savedLayout)),
    ...colorActions(setEdits),
    ...logoActions(setEdits, setSlotErrors),
    restore: () => clear((current) => restoreEdits(t('identity.default_name'), current)),
    discard: useCallback(() => clear({}), [clear]),
    /** Drops what a save already wrote, once the saved identity is read again. */
    forget: (keys: readonly (keyof Edits)[]) => setEdits((current) => without(current, keys)),
  };
}

export type IdentityDraft = ReturnType<typeof useIdentityDraft>;

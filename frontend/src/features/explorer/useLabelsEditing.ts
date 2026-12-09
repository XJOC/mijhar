import { useCallback, useState } from 'react';

/** Whether the names form is open, and whether the last one closed by saving. */
export function useLabelsEditing() {
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const dismissSaved = useCallback(() => setSaved(false), []);
  return {
    editing,
    saved,
    toggle: () => {
      setSaved(false);
      setEditing((open) => !open);
    },
    close: () => setEditing(false),
    finishSave: () => {
      setSaved(true);
      setEditing(false);
    },
    dismissSaved,
  };
}

export type LabelsEditing = ReturnType<typeof useLabelsEditing>;

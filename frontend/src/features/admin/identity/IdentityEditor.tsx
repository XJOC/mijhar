import { useState, type DragEvent } from 'react';

import type { Identity } from '../../../api/identity';
import type { Layout } from '../../../api/types';
import { Button } from '../../../components/Button';
import { t } from '../../../i18n';
import { useMe } from '../../auth/useMe';
import { initialOf } from '../../workspace/initial';
import { blocking, changed, draftOf, isChanged, isRestored } from './draft';
import { noteOf, PageHead } from './PageHead';
import { PreviewStage } from './PreviewStage';
import { SaveFailure } from './save';
import { StepColumn } from './StepColumn';
import { useFadesOnDark } from './useFadesOnDark';
import { useIdentityDraft } from './useIdentityDraft';
import { refusal, useSaveIdentity } from './useSaveIdentity';

/** Under the header after a save that failed: what users now have, why when the server said, and a retry. */
function SaveStrip({ failure, onRetry }: { failure: unknown; onRetry: () => void }) {
  const partial = failure instanceof SaveFailure && failure.written.length > 0;
  const reason = refusal(failure);
  return (
    <div role="alert" className="flex items-center gap-4 border-b border-seam bg-[color-mix(in_oklab,var(--color-down)_8%,var(--color-bg))] px-6 py-2.5 text-control max-phone:flex-wrap max-phone:px-3.5">
      <div className="min-w-0">
        <p>{t(partial ? 'identity.save_partial' : 'identity.save_failed')}</p>
        {reason !== null && <p className="text-label text-ink-2">{`${reason}.`}</p>}
      </div>
      <Button className="ms-auto shrink-0" onClick={onRetry}>
        {t('action.retry')}
      </Button>
    </div>
  );
}

// A file dropped beside a slot would otherwise leave the page to open it.
const ignoreDrop = (event: DragEvent) => event.preventDefault();

/** The save bar's state and its two actions. */
function useSaveBar(identity: Identity, state: ReturnType<typeof useIdentityDraft>) {
  const save = useSaveIdentity(identity, state);
  const dirty = isChanged(changed(identity, state.edits));
  const reason = blocking(state.verdict);
  const blocked = reason === null ? null : t(reason);
  const busy = save.isPending;
  return {
    save,
    head: {
      note: noteOf({ busy, blocked, dirty, justSaved: save.isSuccess, isDefault: isRestored(draftOf(identity, {}), {}) }),
      busy,
      canSave: dirty && blocked === null && !busy,
      canCancel: Object.keys(state.edits).length > 0 && !busy,
      onSave: () => save.mutate(),
      onCancel: () => {
        state.discard();
        save.reset();
      },
    },
  };
}

/** The stepper beside the live preview of both themes (DESIGN.md, Identity settings). */
export function IdentityEditor({ identity, layout }: { identity: Identity; layout: Layout }) {
  const state = useIdentityDraft(identity, layout);
  const { save, head } = useSaveBar(identity, state);
  const [open, setOpen] = useState<number | null>(0);
  const [peek, setPeek] = useState(false);
  const me = useMe();
  const faded = useFadesOnDark(state.draft.light?.url ?? null);
  return (
    <div onDragOver={ignoreDrop} onDrop={ignoreDrop} className="flex h-full min-h-0 flex-col max-phone:h-auto max-phone:pb-24">
      <PageHead {...head} onPreview={() => setPeek(true)} />
      {save.isError && <SaveStrip failure={save.error} onRetry={() => save.mutate()} />}
      <div className="grid min-h-0 flex-1 grid-cols-[400px_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] max-sheet:grid-cols-[360px_minmax(0,1fr)] max-phone:block">
        <StepColumn saved={identity} state={state} faded={faded} open={open} onOpen={setOpen} />
        <PreviewStage draft={state.draft} layout={state.layout} verdict={state.verdict} faded={faded} initial={initialOf(me.data?.name ?? '', me.data?.email ?? '')} open={peek} onClose={() => setPeek(false)} />
      </div>
    </div>
  );
}

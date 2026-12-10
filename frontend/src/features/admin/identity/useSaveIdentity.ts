import { useMutation, useQueryClient } from '@tanstack/react-query';

import type { Identity } from '../../../api/identity';
import type { Settings } from '../../../api/navigation';
import { errorMessage } from '../../../api/errors';
import { ApiError } from '../../../api/client';
import { SETTINGS_KEY } from '../../dashboards/useBoardLayout';
import { playHandOff } from '../../identity/applyIdentity';
import { IDENTITY_KEY } from '../../identity/brand';
import { SaveFailure, saveIdentity } from './save';
import type { IdentityDraft } from './useIdentityDraft';

/** The server's own sentence when it refused a value or a file, which says what to change. */
export function refusal(failure: unknown): string | null {
  const reason = failure instanceof SaveFailure ? failure.reason : null;
  return reason instanceof ApiError && reason.code?.startsWith('identity_') === true ? errorMessage(reason) : null;
}

export function useSaveIdentity(saved: Identity, state: IdentityDraft) {
  const queryClient = useQueryClient();
  return useMutation({
    // The shape sent travels with the reply: a choice made while saving is not what was saved.
    mutationFn: async () => {
      const { draft, edits } = state;
      return { identity: await saveIdentity(draft, edits, saved), layout: edits.layout };
    },
    onSuccess: ({ identity, layout }) => {
      if (layout !== undefined) {
        queryClient.setQueryData<Settings>(SETTINGS_KEY, { board_layout: layout });
      }
      if (identity !== saved) {
        // Before the new identity goes in, so the colours it changes have a transition to run.
        playHandOff();
        queryClient.setQueryData<Identity>(IDENTITY_KEY, identity);
      }
      state.discard();
    },
    onError: async (failure) => {
      if (!(failure instanceof SaveFailure)) {
        return;
      }
      const message = refusal(failure);
      if (failure.slot !== null && message !== null) {
        state.setSlotError(failure.slot, `${message}.`);
      }
      // Part of it is saved: read what users now see, and keep marked only what is not.
      if (failure.written.length > 0) {
        await queryClient.invalidateQueries({ queryKey: IDENTITY_KEY });
        state.forget(failure.written);
      }
    },
  });
}

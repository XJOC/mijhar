import type { Identity, IdentityInput } from '../../../api/identity';
import { apiSend, apiUpload } from '../../../api/client';
import { inputOf, type Draft, type Edits, type Slot } from './draft';

export interface IdentityApi {
  upload: (slot: Slot, file: File) => Promise<unknown>;
  update: (input: IdentityInput) => Promise<Identity>;
  remove: (slot: Slot) => Promise<unknown>;
}

const SERVER: IdentityApi = {
  upload: (slot, file) => apiUpload(`/admin/identity/logo/${slot}`, file),
  // The route answers with the identity; `null` is only for a reply with no body.
  update: async (input) => (await apiSend<Identity>('PUT', '/admin/identity', input)) as Identity,
  remove: (slot) => apiSend('DELETE', `/admin/identity/logo/${slot}`),
};

/** A save that stopped: why, what had already been written, and the slot whose file was refused. */
export class SaveFailure extends Error {
  readonly reason: unknown;
  readonly written: readonly (keyof Edits)[];
  readonly slot: Slot | null;

  constructor(reason: unknown, written: readonly (keyof Edits)[], slot: Slot | null) {
    super('the identity was not saved');
    this.name = 'SaveFailure';
    this.reason = reason;
    this.written = written;
    this.slot = slot;
  }
}

const VALUES: readonly (keyof Edits)[] = ['name', 'primary', 'second', 'mode', 'primaryText', 'secondText'];

/**
 * Writes the draft: the new files first, since a file is what the server is most
 * likely to refuse and nothing has changed yet when it does; then the four
 * values; then the logos taken away. Answers with the identity as it then is.
 */
export async function saveIdentity(draft: Draft, edits: Edits, saved: Identity, api: IdentityApi = SERVER): Promise<Identity> {
  const written: (keyof Edits)[] = [];
  let slot: Slot | null = null;
  try {
    for (const target of ['light', 'dark'] as const) {
      const edit = edits[target];
      if (edit !== undefined && edit !== 'remove' && draft[target] !== null) {
        slot = target;
        await api.upload(target, edit.file);
        written.push(target);
      }
    }
    slot = null;
    const identity = await api.update(inputOf(draft));
    written.push(...VALUES);
    // Deleting the main logo takes the dark one with it.
    if (edits.light === 'remove' && saved.logos.light !== null) {
      await api.remove('light');
      return { ...identity, logos: { light: null, dark: null } };
    }
    if (edits.dark === 'remove' && saved.logos.dark !== null) {
      await api.remove('dark');
      return { ...identity, logos: { ...identity.logos, dark: null } };
    }
    return identity;
  } catch (error) {
    throw new SaveFailure(error, written, slot);
  }
}

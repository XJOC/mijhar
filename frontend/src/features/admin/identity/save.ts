import type { Identity, IdentityInput } from '../../../api/identity';
import { apiSend, apiUpload } from '../../../api/client';
import type { Layout } from '../../../api/types';
import { changed, inputOf, type Draft, type Edits, type Slot } from './draft';

export interface IdentityApi {
  upload: (slot: Slot, file: File) => Promise<unknown>;
  update: (input: IdentityInput) => Promise<Identity>;
  remove: (slot: Slot) => Promise<unknown>;
  layout: (layout: Layout) => Promise<unknown>;
}

const SERVER: IdentityApi = {
  upload: (slot, file) => apiUpload(`/admin/identity/logo/${slot}`, file),
  // The route answers with the identity; `null` is only for a reply with no body.
  update: async (input) => (await apiSend<Identity>('PUT', '/admin/identity', input)) as Identity,
  remove: (slot) => apiSend('DELETE', `/admin/identity/logo/${slot}`),
  layout: (layout) => apiSend('PUT', '/admin/settings', { board_layout: layout }),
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

const VALUES: readonly (keyof Edits)[] = ['name', 'primary', 'second', 'mode', 'currency', 'primaryText', 'secondText'];

/** Deleting the main logo takes the dark one with it. */
async function removeLogos(identity: Identity, edits: Edits, saved: Identity, api: IdentityApi): Promise<Identity> {
  if (edits.light === 'remove' && saved.logos.light !== null) {
    await api.remove('light');
    return { ...identity, logos: { light: null, dark: null } };
  }
  if (edits.dark === 'remove' && saved.logos.dark !== null) {
    await api.remove('dark');
    return { ...identity, logos: { ...identity.logos, dark: null } };
  }
  return identity;
}

/**
 * Writes the draft: the new files first, since a file is what the server is most
 * likely to refuse and nothing has changed yet when it does; then the five
 * values; then the logos taken away; then the card shape, which is sent only
 * when it changed. A change of shape alone writes no identity. Answers with
 * the identity as it then is, the saved one itself when none was written.
 */
export async function saveIdentity(draft: Draft, edits: Edits, saved: Identity, api: IdentityApi = SERVER): Promise<Identity> {
  const written: (keyof Edits)[] = [];
  const steps = changed(saved, edits);
  const shapeOnly = steps.shape && !(steps.name || steps.logo || steps.color || steps.charts || steps.currency);
  let slot: Slot | null = null;
  try {
    let identity = saved;
    if (!shapeOnly) {
      for (const target of ['light', 'dark'] as const) {
        const edit = edits[target];
        if (edit !== undefined && edit !== 'remove' && draft[target] !== null) {
          slot = target;
          await api.upload(target, edit.file);
          written.push(target);
        }
      }
      slot = null;
      const updated = await api.update(inputOf(draft));
      written.push(...VALUES);
      identity = await removeLogos(updated, edits, saved, api);
    }
    if (edits.layout !== undefined) {
      await api.layout(edits.layout);
    }
    return identity;
  } catch (error) {
    throw new SaveFailure(error, written, slot);
  }
}

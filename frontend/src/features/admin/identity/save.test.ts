import { expect, test } from 'vitest';

import type { Identity, IdentityInput } from '../../../api/identity';
import { draftOf, type Edits, type PickedLogo } from './draft';
import { SaveFailure, saveIdentity, type IdentityApi } from './save';

const logo = { url: '/api/v1/identity/logo/light?v=1', width: 128, height: 128, wide: false };
const saved: Identity = {
  product_name: 'Rawasi',
  primary_color: null,
  second_color: null,
  chart_mode: 'follow',
  currency: 'SAR',
  tokens: null,
  logos: { light: logo, dark: logo },
};
const file = new File([], 'a.svg');
const picked: PickedLogo = { file, url: 'blob:a', width: 64, height: 64 };

/** An API that notes each call, and fails at the one named. */
function fake(failAt?: string) {
  const calls: string[] = [];
  const call = (name: string) => {
    calls.push(name);
    return name === failAt ? Promise.reject(new Error(name)) : Promise.resolve(null);
  };
  const api: IdentityApi = {
    upload: (slot) => call(`upload ${slot}`),
    update: async (input: IdentityInput) => {
      await call('update');
      return { ...saved, ...input };
    },
    remove: (slot) => call(`remove ${slot}`),
    layout: (layout) => call(`layout ${layout}`),
  };
  return { api, calls };
}

const save = (edits: Edits, api: IdentityApi) => saveIdentity(draftOf(saved, edits), edits, saved, api);

test('files go first, then the values, then what is taken away', async () => {
  const { api, calls } = fake();
  const result = await save({ light: picked, dark: 'remove', name: 'Next' }, api);
  expect(calls).toEqual(['upload light', 'update', 'remove dark']);
  expect(result.product_name).toBe('Next');
  expect(result.logos.dark).toBeNull();
});

test('taking the main logo away sends no file for the dark one and takes both', async () => {
  const { api, calls } = fake();
  const result = await save({ light: 'remove', dark: picked }, api);
  expect(calls).toEqual(['update', 'remove light']);
  expect(result.logos).toEqual({ light: null, dark: null });
});

test('an empty slot is not deleted', async () => {
  const { api, calls } = fake();
  await saveIdentity(draftOf({ ...saved, logos: { light: null, dark: null } }, { light: 'remove', dark: 'remove' }), { light: 'remove', dark: 'remove' }, { ...saved, logos: { light: null, dark: null } }, api);
  expect(calls).toEqual(['update']);
});

test('a refused file stops the save before anything is written', async () => {
  const { api, calls } = fake('upload light');
  const failure = await save({ light: picked }, api).catch((error: unknown) => error);
  expect(failure).toBeInstanceOf(SaveFailure);
  expect(failure).toMatchObject({ written: [], slot: 'light' });
  expect(calls).toEqual(['upload light']);
});

test('a later failure says what was already written', async () => {
  const { api } = fake('upload dark');
  await expect(save({ light: picked, dark: picked }, api)).rejects.toMatchObject({ written: ['light'], slot: 'dark' });
  const removal = fake('remove dark');
  const failure = (await save({ dark: 'remove' }, removal.api).catch((error: unknown) => error)) as SaveFailure;
  expect(failure.slot).toBeNull();
  expect(failure.written).toContain('name');
});

test('a change of card shape alone sends the shape and writes no identity', async () => {
  const { api, calls } = fake();
  await expect(save({ layout: 'spaced' }, api)).resolves.toBe(saved);
  expect(calls).toEqual(['layout spaced']);
});

test('the shape goes after the identity, and only when it changed', async () => {
  const both = fake();
  await save({ name: 'Next', dark: 'remove', layout: 'spaced' }, both.api);
  expect(both.calls).toEqual(['update', 'remove dark', 'layout spaced']);
  const name = fake();
  await save({ name: 'Next' }, name.api);
  expect(name.calls).toEqual(['update']);
});

test('either write failing leaves the other told truly', async () => {
  const shape = fake('layout spaced');
  await expect(save({ name: 'Next', layout: 'spaced' }, shape.api)).rejects.toMatchObject({ written: expect.arrayContaining(['name']), slot: null });
  const identity = fake('update');
  await expect(save({ name: 'Next', layout: 'spaced' }, identity.api)).rejects.toMatchObject({ written: [] });
  expect(identity.calls).toEqual(['update']);
  await expect(save({ layout: 'spaced' }, fake('layout spaced').api)).rejects.toMatchObject({ written: [] });
});

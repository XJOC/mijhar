import { describe, expect, it } from 'vitest';

import { t } from '../../i18n';
import { available, current, mountLink, settle, token } from './deliveryFixture';

const changes = [
  ['replacement', current('second')],
  ['expiry', { ...available, expired: true }],
  ['cancellation', available],
  ['loss of access', null],
] as const;

describe.each(['page', 'dialog'] as const)('file delivery from the %s', entry => {
  it.each(changes)('rejects a delayed issue response after %s', async (_, status) => {
    const view = await mountLink(entry);
    await view.begin();
    await view.finish(status);
    view.assertClosed();
    await view.refresh(current('restored'));
    view.assertClosed();
    expect(view.has(t('assistant.paste'))).toBe(true);
  });

  it('rejects a delayed response even after the same policy is restored and reissued', async () => {
    const view = await mountLink(entry);
    await view.begin();
    await view.refresh(null);
    expect(view.has(t('assistant.closed'))).toBe(true);
    await view.refresh(available);
    expect(view.has(t('assistant.issue'))).toBe(true);
    await view.finish(current('restored'));
    expect(view.has(t('assistant.paste'))).toBe(true);
    view.assertClosed();
  });

  it.each(changes)('withdraws an unopened file after %s', async (_, status) => {
    const view = await mountLink(entry);
    await view.begin();
    await view.finish(current('first'));
    expect(view.has(t('assistant.show'))).toBe(true);
    await view.refresh(status);
    view.assertClosed();
    await view.refresh(current('restored'));
    view.assertClosed();
  });

  it.each(changes)('erases the revealed file after %s', async (_, status) => {
    const view = await mountLink(entry);
    await view.begin();
    await view.finish(current('first'));
    const area = await view.reveal();
    expect(JSON.parse(area.value)).toEqual({ origin: 'https://example.test', token });
    await view.refresh(status);
    expect(area.value).toBe('');
    view.assertClosed();
    await view.refresh(current('restored'));
    view.assertClosed();
  });
});

describe.each(['page', 'dialog'] as const)('pending status in the %s', entry => {
  it.each(changes)('withholds the file while a check reporting %s is pending', async (_, status) => {
    const view = await mountLink(entry);
    await view.begin();
    await view.finish(current('first'));
    expect(view.has(t('assistant.show'))).toBe(true);
    const complete = view.pendingRefresh(status);
    await settle();
    const delivered = await view.tryReveal();
    complete();
    await settle();
    view.assertClosed();
    expect(delivered).toBe(false);
  });

  it('expires locally while the status request is still pending', async () => {
    const view = await mountLink(entry);
    await view.begin();
    await view.finish(current('first', 2));
    const area = await view.reveal();
    expect(area.value).toContain(token);
    const complete = view.pendingRefresh({ ...available, expired: true });
    await settle(2000);
    expect(area.value).toBe('');
    view.assertClosed();
    expect(view.has(t('assistant.expired'))).toBe(true);
    complete();
    await settle();
    view.assertClosed();
  });
});

describe.each(['page', 'dialog'] as const)('unchanged grant in the %s', entry => {
  it('keeps the first reveal available after a delayed check', async () => {
    const view = await mountLink(entry);
    await view.begin();
    await view.finish(current('first'));
    expect(view.has(t('assistant.show'))).toBe(true);

    const complete = view.pendingRefresh(current('first', 59));
    // Attempt a reveal before React can disable the button, then again while waiting.
    expect(await view.tryReveal()).toBe(false);
    await settle(1000);
    expect(await view.tryReveal()).toBe(false);
    complete();
    await settle();

    expect(view.has(t('assistant.show'))).toBe(true);
    const area = await view.reveal();
    expect(JSON.parse(area.value)).toEqual({ origin: 'https://example.test', token });
  });

  it('clears an open file throughout a delayed check and restores it without another reveal', async () => {
    const view = await mountLink(entry);
    await view.begin();
    await view.finish(current('first'));
    const area = await view.reveal();
    const original = area.value;
    expect(JSON.parse(original)).toEqual({ origin: 'https://example.test', token });

    const complete = view.pendingRefresh(current('first', 59));
    await settle();
    expect(area.value).toBe('');
    await settle(1000);
    expect(area.value).toBe('');
    complete();
    await settle();

    expect(area.value).toBe(original);
    expect(view.has(t('assistant.show'))).toBe(false);
  });
});

import { describe, expect, it, vi } from 'vitest';

import { t } from '../../i18n';
import { available, current, mountLink, settle } from './deliveryFixture';

describe.each(['page', 'dialog'] as const)('private file focus in the %s', entry => {
  it('focuses reveal on entry and keeps the field scrollable while checking', async () => {
    const view = await mountLink(entry);
    await view.begin();
    const prototype: HTMLElement = Object.getPrototypeOf(document.createElement('button'));
    const focus = vi.spyOn(prototype, 'focus');
    await view.finish(current('first'));
    expect(focus.mock.contexts.at(-1)).toMatchObject({ textContent: t('assistant.show') });
    const area = await view.reveal();
    expect(focus.mock.contexts.at(-1)).toBe(area);
    const calls = focus.mock.calls.length;
    const complete = view.pendingRefresh(current('first', 45));
    await settle();
    expect(area.value).toBe('');
    expect(area.attributes.get('placeholder')).toBe(t('assistant.checking'));
    expect(area.attributes.get('class')).toContain('shrink-0');
    expect(area.attributes.get('class')).toContain('overflow-y-auto');
    complete();
    await settle();
    expect(focus).toHaveBeenCalledTimes(calls);
  });

  it('moves focus to the expiry message when the file dialog disappears', async () => {
    const view = await mountLink(entry);
    await view.begin();
    await view.finish(current('first'));
    const area = await view.reveal();
    const prototype: HTMLElement = Object.getPrototypeOf(area);
    const focus = vi.spyOn(prototype, 'focus');
    await view.refresh({ ...available, expired: true });
    view.assertClosed();
    expect(area.value).toBe('');
    expect(focus.mock.contexts.at(-1)).toMatchObject({ textContent: t('assistant.expired') });
  });
});

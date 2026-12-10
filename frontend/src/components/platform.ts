/** Apple keyboards name the modifier ⌘; everyone else presses Ctrl. */
export const APPLE = /Mac|iPhone|iPad/.test(globalThis.navigator?.userAgent ?? '');

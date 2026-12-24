/** A condition to read, with nothing to press, so it needs no room for a finger. */
export const READ_ONLY_CHIP =
  'flex h-field min-w-0 items-center gap-1.5 rounded-md border border-seam bg-panel ps-2.75 pe-2.25 text-control whitespace-nowrap';

// DESIGN.md, Filter select: a 40px panel chip (44px under a finger), the muted field name, then the value.
export const CHIP = `relative ${READ_ONLY_CHIP} max-phone:h-11 max-phone:flex-1 pointer-coarse:h-11`;

/** A condition to read, with nothing to press. */
export const READ_ONLY_CHIP =
  'flex h-field min-w-0 items-center gap-2 rounded-sm border border-seam-strong bg-panel ps-3.5 pe-3 text-control whitespace-nowrap';

// DESIGN.md, Filter select: a 44px chip, the muted field name, then the value, which is what a glance looks for.
export const CHIP = `relative ${READ_ONLY_CHIP}`;

/** A dashboard's own filter: taller on phones, where its name stands over its value (`ChipWords`). */
export const FILTER_CHIP = `${CHIP} max-phone:h-13`;

/** On phones as many share a row as their words allow, three of short ones, and what each row leaves is shared out. */
export const FILTER_PLACE = 'min-w-0 max-phone:max-w-full max-phone:min-w-[30%] max-phone:grow';

export const CHIP_VALUE = 'min-w-0 max-w-full truncate font-semibold';

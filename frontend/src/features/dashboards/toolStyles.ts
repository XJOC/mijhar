// The card's icon tools (DESIGN.md, Header): 32px drawn and 44px to touch, the extra being an invisible layer.
// Always in sight and lighter than the title until the pointer or the keyboard is in the card.
export const CARD_TOOL =
  'relative grid size-tool shrink-0 place-items-center rounded-sm text-muted no-underline opacity-75 transition-[color,background-color,opacity] duration-150 ease-standard after:absolute after:-inset-1.5 group-hover/card:opacity-100 group-focus-within/card:opacity-100 hover:bg-panel-2 hover:text-ink disabled:cursor-not-allowed max-phone:size-11 max-phone:after:hidden';

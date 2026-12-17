type Edges = Pick<DOMRect, 'left' | 'right'>;

export function panelInset(row: Edges, chip: Edges, width: number, rtl: boolean): number {
  const start = rtl ? row.right - chip.right : chip.left - row.left;
  const lastStart = Math.max(0, row.right - row.left - width);
  return Math.min(lastStart, Math.max(0, start)) - start;
}

export function positionValuePanel(panel: HTMLElement, row: HTMLElement, chip: Element) {
  const style = getComputedStyle(panel);
  // Let the same CSS breakpoint that creates the phone sheet own both edges.
  if (style.position === 'fixed') {
    panel.style.removeProperty('inset-inline-start');
    panel.style.removeProperty('max-width');
    return;
  }

  // A question can put the form directly in a padded, scrolling main element.
  const padding = getComputedStyle(row);
  const start = row.getBoundingClientRect().left + row.clientLeft;
  const left = start + parseFloat(padding.paddingLeft);
  const right = start + row.clientWidth - parseFloat(padding.paddingRight);
  panel.style.maxWidth = `${String(Math.max(0, right - left))}px`;
  const inset = panelInset({ left, right }, chip.getBoundingClientRect(), panel.getBoundingClientRect().width, style.direction === 'rtl');
  panel.style.insetInlineStart = `${String(inset)}px`;
}

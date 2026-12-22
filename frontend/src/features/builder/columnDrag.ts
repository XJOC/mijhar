import type { DragEvent } from 'react';

import type { ShelfColumn } from './columnActions';

// The column being dragged from the shelf. The browser hides a drag's data until the drop, and a row has to know the
// column while it hovers to say whether it takes it, so the column waits here; one page has one drag at a time.
let dragged: ShelfColumn | null = null;

const TYPE = 'application/x-mijhar-column';

export function startColumnDrag(event: DragEvent, column: ShelfColumn, name: string) {
  dragged = column;
  event.dataTransfer.effectAllowed = 'copy';
  // Firefox starts no drag without data; the name is what a drop outside the page gets.
  event.dataTransfer.setData(TYPE, '');
  event.dataTransfer.setData('text/plain', name);
}

export function endColumnDrag() {
  dragged = null;
}

/** The column over a row, or null when what is dragged came from elsewhere. */
export function draggedColumn(event: DragEvent): ShelfColumn | null {
  return event.dataTransfer.types.includes(TYPE) ? dragged : null;
}

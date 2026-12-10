/* The copy of a card that follows the pointer while it is dragged. */

export interface Ghost {
  /** By how far from where the card was picked up. */
  move: (dx: number, dy: number) => void;
  label: (text: string) => void;
  remove: () => void;
}

const BOX = 'pointer-events-none fixed top-0 z-40 flex flex-col overflow-hidden rounded-md border border-accent bg-panel opacity-92';
const CHIP = 'absolute start-2.5 bottom-2 rounded-sm border border-accent bg-panel-2 px-1.75 text-label-small whitespace-nowrap text-ink';

/** A canvas clones empty, so each chart is drawn again onto its copy. */
function copyCharts(from: HTMLElement, to: HTMLElement): void {
  const drawn = from.querySelectorAll('canvas');
  to.querySelectorAll('canvas').forEach((canvas, index) => {
    const source = drawn[index];
    if (source !== undefined && source.width > 0 && source.height > 0) {
      canvas.getContext('2d')?.drawImage(source, 0, 0);
    }
  });
}

/** `labelled` is the board's ghost, which names where it would land; a map block is too small for that. */
export function createGhost(source: HTMLElement, labelled: boolean): Ghost {
  const rect = source.getBoundingClientRect();
  const ghost = document.createElement('div');
  ghost.className = BOX;
  ghost.setAttribute('aria-hidden', 'true');
  ghost.dataset.arrangeGhost = '';
  Object.assign(ghost.style, { left: '0', width: `${String(rect.width)}px`, height: `${String(rect.height)}px` });
  const copy = source.cloneNode(true) as HTMLElement;
  // The copy is a picture: it takes no place in the grid and answers to no query for the card.
  copy.removeAttribute('data-arrange');
  copy.removeAttribute('style');
  copy.querySelectorAll('[data-corner]').forEach((corner) => corner.remove());
  copy.querySelectorAll('[data-card], [id]').forEach((node) => {
    node.removeAttribute('data-card');
    node.removeAttribute('id');
  });
  copy.classList.add('h-full');
  copyCharts(source, copy);
  const chip = document.createElement('span');
  chip.className = CHIP;
  ghost.append(copy, chip);
  chip.hidden = !labelled;
  document.body.append(ghost);
  const move = (dx: number, dy: number) => {
    ghost.style.transform = `translate(${String(rect.left + dx)}px, ${String(rect.top + dy)}px)`;
  };
  move(0, 0);
  return {
    move,
    label: (text) => {
      chip.textContent = text;
    },
    remove: () => ghost.remove(),
  };
}

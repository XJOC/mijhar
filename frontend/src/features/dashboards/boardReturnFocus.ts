import type { BoardJump } from './boardReturn';

function scrollHosts(cardId: number) {
  const card = document.querySelector<HTMLElement>(`main [data-card="${String(cardId)}"]`);
  const board = document.querySelector<HTMLElement>('main h1')?.closest<HTMLElement>('.overflow-auto');
  const table = card?.querySelector('table')?.parentElement;
  return { board, table, card };
}

export function capturePosition(cardId: number) {
  if (typeof document === 'undefined') return null;
  const { board, table } = scrollHosts(cardId);
  const strip = document.querySelector<HTMLElement>('main [data-drill-filter]')?.dataset;
  return {
    // Only remember which control was present. Never keep the old label, action or previous values.
    filter: strip?.drillCard === String(cardId) ? strip.drillFilter : undefined,
    page: document.scrollingElement?.scrollTop ?? 0,
    board: board?.scrollTop ?? 0,
    table: table?.scrollTop ?? 0,
    inline: table?.scrollLeft ?? 0,
  };
}

export function focusHeading() {
  const heading = document.querySelector<HTMLElement>('main h1');
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

function restoreMark(mark: NonNullable<BoardJump['mark']>, position: BoardJump['position']) {
  const { board, table, card } = scrollHosts(mark.cardId);
  if (position) {
    if (board) board.scrollTop = position.board;
    if (document.scrollingElement) document.scrollingElement.scrollTop = position.page;
    if (table) {
      table.scrollTop = position.table;
      table.scrollLeft = position.inline;
    }
  }
  if (!card) return false;
  const buttons = card.querySelectorAll<HTMLElement>('[data-mark]');
  const button = [...buttons].find(({ dataset }) =>
    dataset.value === mark.value && (dataset.column === undefined || dataset.column === mark.column));
  const plot = card.querySelector<HTMLElement>('[role="group"][tabindex][aria-roledescription]');
  const target = button ?? plot;
  if (!target) return false;
  // A tap on Back can suppress :focus-visible. Keep the indicator inside the clipped plot.
  const indicator = ['outline-2', 'outline-accent', '-outline-offset-2'];
  target.classList.add(...indicator);
  target.addEventListener('blur', () => target.classList.remove(...indicator), { once: true });
  target.focus({ preventScroll: true });
  return true;
}

/** Cards and virtual table rows can arrive after the definition. Never steal focus from a reader who moved on. */
export function restorePosition(jump: Pick<BoardJump, 'mark' | 'position'>) {
  const { mark, position } = jump;
  if (!mark) {
    focusHeading();
    return;
  }
  const main = document.querySelector('main');
  if (!main || restoreMark(mark, position)) return;
  const observer = new MutationObserver(() => {
    if (restoreMark(mark, position)) stop();
  });
  const timer = window.setTimeout(() => {
    stop();
    focusHeading();
  }, 5000);
  function stop() {
    observer.disconnect();
    window.clearTimeout(timer);
    document.removeEventListener('pointerdown', stop, true);
    document.removeEventListener('keydown', stop, true);
    document.removeEventListener('wheel', stop, true);
  }
  observer.observe(main, { childList: true, subtree: true });
  document.addEventListener('pointerdown', stop, true);
  document.addEventListener('keydown', stop, true);
  document.addEventListener('wheel', stop, true);
  return stop;
}

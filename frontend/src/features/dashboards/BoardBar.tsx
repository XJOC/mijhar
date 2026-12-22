import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';

// Pixels: the name's row, and the phone's top bar, which is already stuck above the board.
const NAME_ROW = 32;
const TOP_BAR = 52;
const PHONE = '(width < 761px)';

function usePhone(): boolean {
  const [phone, setPhone] = useState(() => globalThis.matchMedia?.(PHONE).matches ?? false);
  useEffect(() => {
    const media = globalThis.matchMedia?.(PHONE);
    const read = () => setPhone(media?.matches ?? false);
    media?.addEventListener('change', read);
    return () => media?.removeEventListener('change', read);
  }, []);
  return phone;
}

/** Whether the page's title has left the top, so the bar says which dashboard this is. */
function useTitleGone(bar: RefObject<HTMLDivElement | null>, phone: boolean): boolean {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const scroller = bar.current?.parentElement;
    const title = scroller?.querySelector('h1');
    if (!scroller || !title || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }
    // On a phone the document scrolls; above it the board's own box does.
    const above = phone ? TOP_BAR + NAME_ROW : NAME_ROW;
    const observer = new IntersectionObserver(([entry]) => setGone(entry?.isIntersecting === false), {
      root: phone ? null : scroller,
      rootMargin: `-${String(above)}px 0px 100% 0px`,
    });
    observer.observe(title);
    return () => observer.disconnect();
  }, [bar, phone]);
  return gone;
}

/**
 * A bar taller than a quarter of the window lets its filters scroll away. Measured on the whole bar each time,
 * and switched on the element itself, so nothing is painted between the two shapes. What is left stuck is
 * published for focus and scrolling to stop below.
 */
function useFit(bar: RefObject<HTMLDivElement | null>, phone: boolean) {
  useEffect(() => {
    const element = bar.current;
    const scroller = element?.parentElement;
    if (!element || !scroller || typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const fit = () => {
      element.removeAttribute('data-split');
      const whole = element.offsetHeight;
      const split = whole > window.innerHeight / 4;
      if (split) element.setAttribute('data-split', '');
      const tabs = element.querySelector<HTMLElement>('[role="tablist"]')?.parentElement;
      const stuck = split ? NAME_ROW + (tabs?.offsetHeight ?? 0) : whole;
      scroller.style.setProperty('--bar-h', `${String(stuck + (phone ? TOP_BAR : 0))}px`);
    };
    const uncover = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || element.contains(target) || target.closest('[data-board]') === null) return;
      const under = Number.parseFloat(scroller.style.getPropertyValue('--bar-h'));
      const top = phone ? 0 : scroller.getBoundingClientRect().top;
      const hidden = top + under - target.getBoundingClientRect().top;
      if (hidden > 0) (phone ? window : scroller).scrollBy(0, -hidden);
    };
    fit();
    scroller.addEventListener('focusin', uncover);
    const observer = new ResizeObserver(fit);
    for (const part of element.querySelectorAll('form, [role="tablist"]')) observer.observe(part);
    window.addEventListener('resize', fit);
    return () => {
      observer.disconnect();
      scroller.removeEventListener('focusin', uncover);
      window.removeEventListener('resize', fit);
    };
  });
}

/**
 * The board's second line, the filters and tabs, which stays at the top while the board scrolls; the
 * dashboard's name joins it once the title has left. The name's row is always there, lifted over the line
 * above, so showing it moves nothing.
 */
export function BoardBar({ title, children }: { title: string; children: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null);
  const phone = usePhone();
  const stuck = useTitleGone(bar, phone);
  useFit(bar, phone);
  return (
    // It sticks over the scroller's top padding, which would show a strip of board above it. An open filter
    // panel has to rise above the phone's top bar.
    <div
      ref={bar}
      data-board-bar=""
      data-stuck={stuck ? '' : undefined}
      className="group/bar sticky -top-4.5 z-10 -mx-6 has-[[aria-expanded=true]]:z-40 data-split:contents max-phone:top-13 max-phone:-mx-3.5"
    >
      {/* The page's heading already says the name; this is for the eye. */}
      <div
        aria-hidden="true"
        className="invisible -mt-8 flex h-8 items-end bg-bg px-6 group-data-split/bar:sticky group-data-split/bar:-top-4.5 group-data-split/bar:z-10 group-data-split/bar:-mx-6 group-data-stuck/bar:visible max-phone:px-3.5 max-phone:group-data-split/bar:top-13 max-phone:group-data-split/bar:-mx-3.5"
      >
        <span title={title} className="truncate text-title-card font-semibold">
          {title}
        </span>
      </div>
      <div className="border-b border-transparent bg-bg px-6 group-data-split/bar:contents group-data-stuck/bar:not-has-[[role=tablist]]:border-seam max-phone:px-3.5">
        <div className="flex flex-wrap items-center justify-between gap-x-5 group-data-split/bar:contents">{children}</div>
      </div>
    </div>
  );
}

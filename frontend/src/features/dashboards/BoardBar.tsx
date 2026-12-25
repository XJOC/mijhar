import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';

import { useIsPhone } from '../../components/useIsPhone';

// Pixels.
const NAME_ROW = 32;
// Between the name and the first filter, and between two filters.
const NAME_GAP = 16;
const FILTER_GAP = 8;

/** The height of what is stuck above the board on a phone. */
const topBar = () => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--phone-bar')) || 0;

/**
 * Whether the page's title has left the top, so the bar says which dashboard this is. Looked up with each render: the
 * header arrives with a title of its own once the filters are checked, and one that left the page counts as out of sight.
 */
function useTitleGone(bar: RefObject<HTMLDivElement | null>, phone: boolean, beside: boolean): boolean {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const scroller = bar.current?.parentElement;
    const title = scroller?.querySelector('h1');
    if (!scroller || !title || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }
    // On a phone the document scrolls; above it the board's own box does.
    const above = (phone ? topBar() : 0) + (beside ? 0 : NAME_ROW);
    const observer = new IntersectionObserver(([entry]) => setGone(entry?.isIntersecting === false), {
      root: phone ? null : scroller,
      rootMargin: `-${String(above)}px 0px 100% 0px`,
    });
    observer.observe(title);
    return () => observer.disconnect();
  });
  return gone;
}

/** Whether the name has room before the filters on one line. Tabs take the whole line, so with them it keeps a row of its own. */
function fitsBeside(bar: HTMLElement): boolean {
  const form = bar.querySelector('form');
  const name = bar.querySelector('[data-bar-name]');
  if (form === null || name === null || bar.querySelector('[role="tablist"]') !== null) {
    return false;
  }
  const filters = [...form.children].reduce((sum, filter) => sum + filter.getBoundingClientRect().width + FILTER_GAP, 0);
  return name.scrollWidth + NAME_GAP + filters <= (form.parentElement?.clientWidth ?? 0);
}

/**
 * A bar that would keep more than a quarter of the window, the phone's top bar with it, lets its filters scroll away. Measured on the whole bar each time,
 * and switched on the element itself, so nothing is painted between the two shapes. What is left stuck is
 * published for focus and scrolling to stop below. Returns whether the name stands beside the filters.
 */
function useFit(bar: RefObject<HTMLDivElement | null>, phone: boolean): boolean {
  const [beside, setBeside] = useState(false);
  useEffect(() => {
    const element = bar.current;
    const scroller = element?.parentElement;
    if (!element || !scroller || typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const fit = () => {
      element.removeAttribute('data-split');
      setBeside(fitsBeside(element));
      const whole = element.offsetHeight;
      const split = whole + (phone ? topBar() : 0) > window.innerHeight / 4;
      if (split) element.setAttribute('data-split', '');
      const tabs = element.querySelector<HTMLElement>('[role="tablist"]')?.parentElement;
      const stuck = split ? NAME_ROW + (tabs?.offsetHeight ?? 0) : whole;
      scroller.style.setProperty('--bar-h', `${String(stuck + (phone ? topBar() : 0))}px`);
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
    // The sidebar changes the board's width without the window's; on a phone the page's height is its cards'.
    if (!phone) observer.observe(scroller);
    window.addEventListener('resize', fit);
    return () => {
      observer.disconnect();
      scroller.removeEventListener('focusin', uncover);
      window.removeEventListener('resize', fit);
    };
  });
  return beside;
}

/**
 * The board's second line, the filters and tabs, which stays at the top while the board scrolls; the
 * dashboard's name joins it once the title has left, before the filters where it has the room. Otherwise it has a
 * row that is always there, lifted over the line above, so showing it moves nothing.
 */
export function BoardBar({ title, children }: { title: string; children: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null);
  const phone = useIsPhone();
  const beside = useFit(bar, phone);
  const stuck = useTitleGone(bar, phone, beside);
  // The page's heading already says the name; this is for the eye.
  const name = (
    <span data-bar-name="" title={title} className="truncate text-title-card font-semibold">
      {title}
    </span>
  );
  return (
    // It sticks over the scroller's top padding, which would show a strip of board above it. An open filter
    // panel has to rise above the phone's top bar. The lifted row stretches the bar's box over the page's actions,
    // so the box itself lets presses through and only what is drawn in it takes them.
    <div
      ref={bar}
      data-board-bar=""
      data-stuck={stuck ? '' : undefined}
      className="group/bar pointer-events-none sticky -top-4.5 z-10 -mx-6 *:pointer-events-auto has-[[aria-expanded=true]]:z-40 data-split:contents max-phone:top-(--phone-bar) max-phone:-mx-3.5"
    >
      {!beside && (
        <div
          aria-hidden="true"
          className="invisible -mt-8 flex h-8 items-end bg-page px-6 group-data-split/bar:sticky group-data-split/bar:-top-4.5 group-data-split/bar:z-10 group-data-split/bar:-mx-6 group-data-stuck/bar:visible max-phone:px-3.5 max-phone:group-data-split/bar:top-(--phone-bar) max-phone:group-data-split/bar:-mx-3.5"
        >
          {name}
        </div>
      )}
      <div className="border-b border-transparent bg-page px-6 pb-1 group-data-split/bar:contents group-data-stuck/bar:not-has-[[role=tablist]]:border-seam max-phone:px-3.5">
        <div className={`flex flex-wrap items-center gap-x-5 group-data-split/bar:contents ${beside ? '' : 'justify-between'}`}>
          {beside && (
            <div aria-hidden="true" className={stuck ? 'flex min-w-0 -me-1' : 'invisible absolute'}>
              {name}
            </div>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}

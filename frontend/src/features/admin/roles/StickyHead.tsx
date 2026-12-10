import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * The editor's head, kept in view above 760px while the tree scrolls under it.
 * It takes a seam below only once something is under it.
 */
export function StickyHead({ children }: { children: ReactNode }) {
  const mark = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const element = mark.current;
    if (element === null || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }
    const observer = new IntersectionObserver(([entry]) => setStuck(entry?.isIntersecting === false));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <>
      <div ref={mark} aria-hidden="true" className="h-px" />
      <div className={`sticky -top-4.5 z-6 -mx-6 -mt-px border-b bg-bg px-6 pt-2 pb-2.5 max-phone:static max-phone:mx-0 max-phone:border-b-0 max-phone:p-0 max-phone:pt-2 ${stuck ? 'border-seam' : 'border-transparent'}`}>{children}</div>
    </>
  );
}

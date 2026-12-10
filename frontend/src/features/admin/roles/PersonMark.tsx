import { initialOf } from '../../workspace/initial';

/** A person's first letter in a circle; the name beside it carries the meaning. */
export function PersonMark({ name, email }: { name: string; email: string }) {
  return (
    <span aria-hidden="true" className="grid size-option shrink-0 place-items-center rounded-full border border-seam bg-panel-2 text-label-small font-semibold text-ink-2">
      {initialOf(name, email)}
    </span>
  );
}

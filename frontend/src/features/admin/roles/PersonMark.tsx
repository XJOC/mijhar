import { initialOf } from '../../workspace/initial';

const SIZE = { sm: 'size-7 text-label-small', lg: 'size-9 text-body' } as const;

/** A person's first letter in a circle; the name beside it carries the meaning. */
export function PersonMark({ name, email, size = 'sm' }: { name: string; email: string; size?: keyof typeof SIZE }) {
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-full border border-seam bg-panel-2 font-semibold text-ink-2 ${SIZE[size]}`}>
      {initialOf(name, email)}
    </span>
  );
}

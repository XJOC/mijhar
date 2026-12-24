import { initialOf } from './initial';

const SIZE = { sm: 'size-6 rounded-xs text-label-small', lg: 'size-control rounded-sm text-body' } as const;

/** The first letter of a project's name on the accent wash; the name beside it carries the meaning. */
export function Monogram({ name, size = 'sm' }: { name: string; size?: keyof typeof SIZE }) {
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center bg-accent-wash font-semibold text-accent-text ${SIZE[size]}`}>
      {initialOf(name)}
    </span>
  );
}

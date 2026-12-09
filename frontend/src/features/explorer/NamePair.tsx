import type { DisplayName } from '../builder/labels';

interface NamePairProps {
  name: DisplayName;
  /** Sets an original name that stands alone in mono too, as in the list of tables. */
  monoAlone?: boolean;
}

/** A table or column name as `displayName` chose it: the written name, with the original beside it in mono. */
export function NamePair({ name, monoAlone = false }: NamePairProps) {
  if (name.original === null) {
    return monoAlone ? <span className="font-mono text-figure">{name.text}</span> : <>{name.text}</>;
  }
  return (
    <>
      {name.text}{' '}
      <bdi dir="ltr" className="font-mono text-mono-small font-normal text-muted">
        {name.original}
      </bdi>
    </>
  );
}

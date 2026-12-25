/** A named action's word, or a short one where the row has no room for it. The control's own name stays whole either way. */
export function ActionWords({ full, short }: { full: string; short: string }) {
  return (
    <>
      <span className="short-words:hidden">{full}</span>
      <span className="hidden short-words:inline">{short}</span>
    </>
  );
}

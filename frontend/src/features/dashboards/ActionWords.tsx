/** A named action's word: a phone has room for a short one under the icon. The control's own name stays whole either way. */
export function ActionWords({ full, short }: { full: string; short: string }) {
  return (
    <>
      <span className="max-phone:hidden">{full}</span>
      <span className="phone:hidden">{short}</span>
    </>
  );
}

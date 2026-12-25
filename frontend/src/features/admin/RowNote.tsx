/** What is out of the ordinary about a row, beside its name. What is expected says nothing. */
export function RowNote({ children }: { children: string }) {
  return (
    <span className="rounded-xs border border-seam-strong px-1.5 text-label-small font-normal whitespace-nowrap text-ink-2">
      {children}
    </span>
  );
}

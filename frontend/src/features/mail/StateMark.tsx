import type { DisplayState } from './alertState';

// A shape as well as a colour: a green circle, an amber triangle, a coral diamond. The states that
// have no news are a hollow ring, so they read as quiet.
const SHAPE: Record<DisplayState, { path: string; className: string }> = {
  ok: { path: 'M6 1.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z', className: 'fill-up' },
  met: { path: 'M6 1.2l5 9H1z', className: 'fill-warn' },
  failed: { path: 'M6 .8l5.2 5.2L6 11.2.8 6z', className: 'fill-down' },
  paused: { path: 'M6 2a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', className: 'fill-none stroke-muted' },
  new: { path: 'M6 2a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', className: 'fill-none stroke-muted' },
  checking: { path: 'M6 1.2l5 9H1z', className: 'fill-warn animate-pulse motion-reduce:animate-none' },
};

interface StateMarkProps {
  state: DisplayState;
  size?: number;
  /** Set when the mark sits on a button: the panel-coloured outline keeps it apart from the icon under it. */
  outlined?: boolean;
  className?: string;
}

/** The state's mark. It is decorative: the word beside it, or the button's label, says the state. */
export function StateMark({ state, size = 11, outlined = false, className = '' }: StateMarkProps) {
  const shape = SHAPE[state];
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden="true" focusable="false" className={`shrink-0 ${className}`}>
      {outlined && <path d={shape.path} strokeWidth={3} strokeLinejoin="round" className="fill-panel stroke-panel" />}
      <path d={shape.path} strokeWidth={shape.className.includes('stroke-muted') ? 1.4 : 0} className={shape.className} />
    </svg>
  );
}

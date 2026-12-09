import { t } from '../../i18n';
import { trackOf, type Direction } from './trackGeometry';

interface LimitTrackProps {
  value: number;
  limit: number;
  op: Direction;
  /** 8px in lists, 10px in the inspector, the editor and the email. */
  large?: boolean;
  /** The colour the limit tick's halo takes, so it matches the surface the track sits on. */
  surface?: 'panel' | 'bg';
  /** The one sentence a screen reader gets. */
  label: string;
  dim?: boolean;
}

/**
 * The Limit Track Rule (DESIGN.md): the number against its limit. The fill is the accent, the stretch between
 * value and limit is amber while the condition holds, and the limit is a 2px tick with a halo that lifts it off
 * the fill. Square at the start edge, rounded at the end, in either direction of writing.
 */
export function LimitTrack({ value, limit, op, large = false, surface = 'panel', label, dim = false }: LimitTrackProps) {
  const track = trackOf(value, limit, op);
  const halo = surface === 'panel' ? 'border-panel' : 'border-bg';
  return (
    <span role="img" aria-label={label} className={`relative block rounded-hair bg-grid ${large ? 'h-2.5' : 'h-2'} ${dim ? 'opacity-60' : ''}`}>
      <i className="absolute inset-y-0 start-0 rounded-e-[3px] bg-accent" style={{ width: `${String(track.fillTo)}%` }} />
      {track.stretch !== null && (
        <i
          className="absolute inset-y-0 rounded-e-[3px] bg-warn"
          style={{ insetInlineStart: `${String(track.stretch.from)}%`, width: `${String(track.stretch.to - track.stretch.from)}%` }}
        />
      )}
      <i
        className={`absolute -inset-y-1.25 -ms-0.75 w-1.5 border-x-2 bg-prev bg-clip-content ${halo}`}
        style={{ insetInlineStart: `${String(track.limitPct)}%` }}
      />
    </span>
  );
}

/** "57، والحد فوق 50، الشرط متحقق": what the track says to a screen reader. */
export function trackSentence(value: string, limit: string, op: Direction, holds: boolean): string {
  return t('alert.track_label')
    .replace('{value}', value)
    .replace('{op}', op === 'gt' ? t('alert.op_above') : t('alert.op_below'))
    .replace('{limit}', limit)
    .replace('{verdict}', holds ? t('alert.verdict_holds') : t('alert.verdict_not'));
}

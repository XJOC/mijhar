import type { Alert } from '../../api/types';
import type { MessageKey } from '../../i18n';

/** What a screen says about an alert: the four states of the server, plus paused and a manual check in flight. */
export type DisplayState = 'ok' | 'met' | 'failed' | 'paused' | 'new' | 'checking';

export function displayState(alert: Pick<Alert, 'paused' | 'state'>, checking = false): DisplayState {
  if (checking) {
    return 'checking';
  }
  return alert.paused ? 'paused' : alert.state;
}

/** The word beside the mark: a state is never told by colour alone (The Alert State Rule). */
export const STATE_WORD: Record<DisplayState, MessageKey> = {
  ok: 'alert.state.ok',
  met: 'alert.state.met',
  failed: 'alert.state.failed',
  paused: 'alert.state.paused',
  new: 'alert.state.new',
  checking: 'alert.state.checking',
};

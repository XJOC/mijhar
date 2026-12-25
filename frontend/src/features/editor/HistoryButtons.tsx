import { useState } from 'react';

import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { LINE_ACTION } from '../dashboards/cardTools';
import type { BuilderCard } from './useBuilderCard';

/** "تراجع" once the question was changed, and "إعادة" once a change was undone. */
export function HistoryButtons({ builder }: { builder: Pick<BuilderCard, 'undo' | 'redo'> }) {
  const [undone, setUndone] = useState(false);
  if (builder.redo !== undefined && !undone) setUndone(true);
  if (builder.undo === undefined && builder.redo === undefined) return null;
  return (undone ? ['undo', 'redo'] as const : ['undo'] as const).map((turn) => (
    // Neither goes nor is `disabled` when its history runs out: the press that empties it would lose its focus.
    <button key={turn} type="button" aria-disabled={builder[turn] === undefined} onClick={() => builder[turn]?.()}
      className={`${LINE_ACTION} aria-disabled:cursor-not-allowed aria-disabled:opacity-60 aria-disabled:hover:bg-transparent`}>
      <Icon name={turn} className="ltr:-scale-x-100" />
      {t(turn === 'undo' ? 'builder.preview_undo' : 'builder.preview_redo')}
    </button>
  ));
}

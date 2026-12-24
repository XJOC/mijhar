import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { LINE_ACTION } from '../dashboards/cardTools';
import type { BuilderCard } from './useBuilderCard';

/** "تراجع", always in its place on a question under way, and "إعادة" once something was undone. */
export function HistoryButtons({ builder }: { builder: BuilderCard }) {
  const turns = (['undo', 'redo'] as const).filter((turn) => turn === 'undo' || builder.redo !== undefined);
  return turns.map((turn) => (
    // Not `disabled`: the press that empties the history would drop the focus it is under.
    <button key={turn} type="button" aria-disabled={builder[turn] === undefined} onClick={() => builder[turn]?.()}
      className={`${LINE_ACTION} aria-disabled:cursor-not-allowed aria-disabled:opacity-60 aria-disabled:hover:bg-transparent`}>
      <Icon name={turn} className="ltr:-scale-x-100" />
      {t(turn === 'undo' ? 'builder.preview_undo' : 'builder.preview_redo')}
    </button>
  ));
}

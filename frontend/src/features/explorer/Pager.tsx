import { Button } from '../../components/Button';
import { inputClass } from '../../components/form';
import { t } from '../../i18n';
import { PER_PAGE_OPTIONS, type TableState } from './tableState';

interface PagerProps {
  state: TableState;
  /** Unknown while the page loads or after it failed. */
  hasNext: boolean | null;
  busy: boolean;
  onChange: (next: TableState) => void;
}

/** Previous and next only: the total is an estimate, so there is no page count to show. */
export function Pager({ state, hasNext, busy, onChange }: PagerProps) {
  return (
    <nav aria-label={t('explorer.pages')} className="flex flex-wrap items-center gap-3 text-control">
      <Button className="max-phone:h-11" disabled={busy || state.page <= 1} onClick={() => onChange({ ...state, page: state.page - 1 })}>
        {t('explorer.previous')}
      </Button>
      <span>
        {t('explorer.page')}{' '}
        <span dir="ltr" className="tabular-nums">
          {state.page}
        </span>
      </span>
      <Button className="max-phone:h-11" disabled={busy || hasNext !== true} onClick={() => onChange({ ...state, page: state.page + 1 })}>
        {t('explorer.next')}
      </Button>
      <label className="flex items-center gap-2">
        {t('explorer.per_page')}
        <select
          value={state.perPage}
          onChange={(event) => onChange({ ...state, page: 1, perPage: Number(event.target.value) })}
          className={`${inputClass} w-max tabular-nums`}
        >
          {PER_PAGE_OPTIONS.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
      </label>
    </nav>
  );
}

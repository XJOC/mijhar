import { IconButton } from '../../components/Button';
import { Icon } from '../../components/icons';
import { plural, t } from '../../i18n';
import { useSubjectText } from '../questions/words';
import { formatNumber } from './charts/format';

interface ChosenPaneProps {
  /** The draft, in the order the link will carry it. */
  values: readonly string[];
  labelOf: (value: string) => string | undefined;
  /** Values the list does not have; empty when the list was cut. */
  gone: ReadonlySet<string>;
  changes: number;
  onRemove: (value: string) => void;
  onClear: () => void;
}

function Pick({ value, label, gone, onRemove }: { value: string; label: string | undefined; gone: boolean; onRemove: () => void }) {
  const shown = label ?? value;
  const asId = label === undefined && /^\d+$/.test(value);
  return (
    <div
      className={`flex min-h-control items-center gap-1 rounded-sm ps-2 pe-0.5 text-control hover:bg-panel-2 max-phone:border max-phone:border-seam-strong max-phone:bg-panel max-phone:ps-2.5 ${gone ? 'items-start py-1 max-phone:items-center max-phone:py-0' : ''}`}
    >
      <span className="min-w-0 flex-1 max-phone:max-w-[52vw] max-phone:flex-none">
        <span className={`block truncate ${asId ? 'font-mono text-code' : ''}`}>{shown}</span>
        {gone && (
          <small className="flex items-center gap-1 text-label-small leading-snug text-warn">
            <Icon name="warn" size={14} />
            {t('valuelist.gone_row')}
          </small>
        )}
      </span>
      <IconButton size="card" label={t('valuelist.remove').replace('{name}', shown)} onClick={onRemove} className="hover:bg-nav-hover max-phone:size-control">
        <Icon name="close" size={16} />
      </IconButton>
    </div>
  );
}

/** The multiple choice's chosen values: what the cards will use, with a way to drop each (DESIGN.md, Chosen pane). */
export function ChosenPane({ values, labelOf, gone, changes, onRemove, onClear }: ChosenPaneProps) {
  const words = useSubjectText();
  return (
    <aside
      aria-label={t('valuelist.chosen')}
      className="flex min-h-0 flex-col overflow-y-auto border-s border-seam bg-bg/40 p-1.5 max-phone:max-h-33 max-phone:flex-none max-phone:flex-row max-phone:flex-wrap max-phone:items-center max-phone:gap-1.5 max-phone:border-s-0 max-phone:border-b max-phone:px-3 max-phone:py-2"
    >
      <h3 className="flex min-h-7.5 items-center justify-between ps-2 pe-1.5 text-label font-medium text-ink-2 max-phone:min-h-5.5 max-phone:basis-full max-phone:p-0">
        {t('valuelist.chosen')}
        {values.length > 0 && <span className="font-figure text-figure-small font-normal text-muted">{formatNumber(values.length)}</span>}
      </h3>
      {changes > 0 && (
        <p role="status" className="px-2 pb-1 text-label text-ink-2 max-phone:basis-full max-phone:p-0">
          {plural('valuelist.pending', changes, formatNumber(changes))}
        </p>
      )}
      {values.length === 0 ? (
        <p className="px-2 py-1 text-label text-muted text-pretty max-phone:p-0">{words('valuelist.chosen_empty')}</p>
      ) : (
        <>
          {values.map((value) => (
            <Pick key={value} value={value} label={labelOf(value)} gone={gone.has(value)} onRemove={() => onRemove(value)} />
          ))}
          <button type="button" onClick={onClear} className="mx-2 mt-1.5 mb-0.5 self-start text-label text-accent-text underline-offset-3 hover:underline max-phone:m-0 max-phone:mx-1">
            {t('valuelist.clear')}
          </button>
        </>
      )}
    </aside>
  );
}

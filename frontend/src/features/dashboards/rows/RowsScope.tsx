import { t } from '../../../i18n';
import { CHIP_VALUE, READ_ONLY_CHIP } from '../filterChip';
import type { Condition } from '../rowsText';

// The clicked condition's border is the accent one instead of the seam, never both.
const CLICKED_CHIP = READ_ONLY_CHIP.replace('border-seam-strong', 'border-accent');

function Chip({ condition, clicked = false }: { condition: Condition; clicked?: boolean }) {
  return (
    <li className={clicked ? CLICKED_CHIP : READ_ONLY_CHIP}>
      <span className="text-muted">{condition.label}</span>
      <span className={CHIP_VALUE}>{condition.text}</span>
    </li>
  );
}

interface RowsScopeProps {
  /** The clicked value, and its series' own on a split chart. */
  clicked: readonly Condition[];
  /** The dashboard's filters in force. */
  filters: readonly Condition[];
}

/**
 * Under the header: the conditions the rows were read with, as the filter
 * chip is drawn but without its chevron. The clicked ones come first, with the
 * accent border; there are no controls, because the filters are the
 * dashboard's own and the clicked value cannot be removed (another is one Back away).
 */
export function RowsScope({ clicked, filters }: RowsScopeProps) {
  return (
    <div className="my-3.5 flex flex-wrap items-center gap-2">
      <ul aria-label={t('rows.scope')} className="m-0 flex list-none flex-wrap gap-2 p-0">
        {clicked.map((condition, index) => (
          <Chip key={index} condition={condition} clicked />
        ))}
        {filters.map((condition) => (
          <Chip key={condition.label} condition={condition} />
        ))}
      </ul>
      <span className="text-label-small text-muted">{t('rows.scope_note')}</span>
    </div>
  );
}

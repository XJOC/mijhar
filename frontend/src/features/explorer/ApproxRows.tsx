import { t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';

/** The server's row estimate, or "unknown" for a view. */
export function ApproxRows({ rows }: { rows: number | null }) {
  if (rows === null) {
    return <span className="text-text-muted">{t('explorer.rows_unknown')}</span>;
  }
  return (
    <span dir="ltr" className="tabular-nums">
      {formatNumber(rows)}
    </span>
  );
}

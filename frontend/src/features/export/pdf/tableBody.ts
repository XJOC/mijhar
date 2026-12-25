import type { Cell, QueryResult, TableColumn, Widget } from '../../../api/types';
import { numericColumns } from '../../../components/DataTable';
import { dateLengths, displayedCell, tableColumns } from '../../../components/tableColumns';
import { language, t } from '../../../i18n';
import { formatFigure } from '../../dashboards/charts/figure';
import { formatDateTime, isMonthColumn, writtenDate } from '../../dashboards/charts/dates';
import { formatCell, isIdColumn, isNumericCell } from '../../dashboards/charts/format';
import { FIGURE, figure } from './figures';
import { FONT_MONO } from './fonts';
import { div, smart, span, txt, type Html } from './html';
import type { PdfColors } from './palette';

// The right is a row's end in English and its start in Arabic.
const NUMBER_SIDE = language.dir === 'ltr' ? 'justify-content:flex-end' : '';

/** The table's row height in pixels, shared with the pagination that counts how many fit. */
export const TABLE_ROW = 26;

interface Column {
  /** The place of its cells in a row. */
  index: number;
  title: string;
  /** What the card says of the column, with the names it gives its values. */
  pref: TableColumn | undefined;
  /** Aligned at the right, header and values, so units stand under units. */
  numeric: boolean;
  /** An identifier, written as stored. */
  raw: boolean;
  money: boolean;
  /** Its dates are months, written without a day. */
  month: boolean;
  /** A date in words needs more of the line than its neighbours. */
  grow: number;
}

/**
 * The columns the card shows on screen, in its order and under its names: a hidden one stays off the paper too.
 * Decided from the whole result, so every page of a long table stands the same way.
 */
export function tableColumnsOf(result: QueryResult, { chart_type, visual_config: { money, table_columns } }: Pick<Widget, 'chart_type' | 'visual_config'>): Column[] {
  const numeric = numericColumns(result);
  const dates = dateLengths(result, true);
  // Only a table card has settings for its columns; a pivot keeps names for its levels there.
  const settings = chart_type === 'table' ? table_columns : undefined;
  return tableColumns(result.columns, settings).map(({ name, index, pref }) => {
    const raw = isIdColumn(name, money);
    const month = isMonthColumn(result.rows.map((row) => row[index] ?? null));
    return {
      index, title: pref?.label ?? name, pref, raw, month,
      money: money.includes(name) && !raw,
      numeric: numeric[index] === true && !raw,
      grow: dates[index] === undefined ? 1 : 1.5,
    };
  });
}

/** What a cell shows, as a reader's table on screen writes it: numbers grouped, dates in words, NULL marked. */
function cellHtml(cell: Cell, column: Column, colors: PdfColors): Html {
  const named = displayedCell(column.pref, cell);
  if (named !== undefined) {
    return smart(named);
  }
  if (cell === null) {
    return span(`font-family:'${FONT_MONO}';font-size:10px;color:${colors.muted};background:${colors.panel2};border-radius:5px;padding:0 4px`, txt(t('value.null')));
  }
  if (typeof cell === 'boolean') {
    return span('', txt(t(cell ? 'value.true' : 'value.false')));
  }
  if (isNumericCell(cell)) {
    return figure(column.money ? formatFigure(cell) : formatCell(cell, column.raw), column.money, colors.ink, 11.5, 500);
  }
  const text = typeof cell === 'string' ? (writtenDate(cell, column.month) ?? formatDateTime(cell)) : String(cell);
  // A written date in an English page is Latin and keeps its order; in Arabic the month's name carries it.
  return smart(text, FIGURE);
}

function tableRow(columns: readonly Column[], line: string, content: (column: Column) => Html, style: string): Html {
  return div(
    `display:flex;align-items:center;height:${String(TABLE_ROW)}px;border-bottom:1px solid ${line};${style}`,
    columns.map((column) =>
      div(`display:flex;flex:${String(column.grow)};min-width:0;padding:0 8px;overflow:hidden;white-space:nowrap;${column.numeric ? NUMBER_SIDE : ''}`, content(column)),
    ),
  );
}

/** Header row, then the given rows. */
export function tableBody(columns: readonly Column[], rows: readonly Cell[][], colors: PdfColors): Html {
  const head = tableRow(columns, colors.seam, (column) => smart(column.title), `font-size:11.5px;font-weight:500;color:${colors.muted}`);
  const body = rows.map((row) => tableRow(columns, colors.grid, (column) => cellHtml(row[column.index] ?? null, column, colors), `font-size:11.5px;color:${colors.ink}`));
  return div('display:flex;flex-direction:column;width:100%', [head, ...body]);
}

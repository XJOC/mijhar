/* What arrange mode says about places, sizes and changes, in the words the editor uses. */
import type { Widget } from '../../../api/types';
import { plural, t } from '../../../i18n';
import { cardSizeWords } from '../../editor/cardLabels';
import { isKpiLike } from '../cardKind';
import { THIRD } from '../units';
import type { Box, Cell } from './placement';

export function placeWords({ col, row }: Cell): string {
  return t('arrange.place').replace('{col}', String(col)).replace('{row}', String(row));
}

export function sizeText(widget: Pick<Widget, 'chart_type'>, box: Pick<Box, 'width' | 'height'>): string {
  return cardSizeWords({ ...widget, width: box.width, height: box.height });
}

/** A card in one line: its name, where it is, and its size. */
export function describeCard(title: string, widget: Pick<Widget, 'chart_type'>, box: Box): string {
  return [title, placeWords(box), sizeText(widget, box)].join(`${t('list.comma')} `);
}

export function changeNote(count: number): string {
  return count === 0 ? t('arrange.no_changes') : plural('arrange.changes', count, String(count));
}

/** What a card does on the phone's two columns, and where it comes in the list. */
export function phoneLine(widget: Pick<Widget, 'chart_type'>, box: Box, index: number, total: number): string {
  const span = isKpiLike(widget.chart_type) && box.width <= THIRD ? t('arrange.phone_half') : t('arrange.phone_full');
  return t('arrange.phone_line').replace('{span}', span).replace('{index}', String(index + 1)).replace('{total}', String(total));
}

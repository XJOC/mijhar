import type { Widget } from '../../api/types';
import type { IconName } from '../../components/icons';
import { plural, t, type MessageKey } from '../../i18n';
import { joinList } from '../../i18n/list';
import { cardOf } from '../dashboards/cardKind';
import { firstLineOf } from '../dashboards/textFormat';
import { CHART_TYPE_LABEL } from './chartTypes';

/** The word for a card's kind in a list: a chart type, or "text" or "heading". */
export function cardTypeLabel(widget: Widget): MessageKey {
  const card = cardOf(widget);
  if (card.kind === 'query') {
    return CHART_TYPE_LABEL[card.widget.chart_type];
  }
  return card.widget.chart_type === 'heading' ? 'widgets.type_heading' : 'widgets.type_text';
}

/** The glyph for a card's kind: a chart type draws its own shape, a text or heading its own. */
export function cardGlyph(widget: Pick<Widget, 'chart_type'>): IconName {
  const kind = widget.chart_type;
  if (kind === 'text' || kind === 'heading' || kind === 'kpi' || kind === 'table') {
    return kind;
  }
  return kind === 'pie' || kind === 'bar' ? 'bars' : 'line';
}

/** What a list calls the card: a query card's title, a heading's text, or a text's first line. */
export function cardListTitle(widget: Widget): string {
  const card = cardOf(widget);
  if (card.kind === 'query') {
    return widget.title;
  }
  const line = card.widget.chart_type === 'heading' ? (widget.body ?? '') : firstLineOf(widget.body ?? '');
  return line === '' ? t('widgets.text_empty') : line;
}

const WIDTH_WORDS: Record<number, MessageKey> = {
  1: 'card_size.width_1',
  2: 'card_size.width_2',
  3: 'card_size.width_3',
  4: 'card_size.width_4',
};

/** "2 columns and 1 row": the card's size in words. A heading spans the board and is one row. */
export function cardSizeWords(widget: Widget): string {
  if (widget.chart_type === 'heading') {
    return t('card_size.width_4');
  }
  const width = t(WIDTH_WORDS[widget.width] ?? 'card_size.width_2');
  return joinList([width, plural('table.rows', widget.height, String(widget.height))]);
}

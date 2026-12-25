import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';

import type { DashboardView, Layout, Widget } from '../../api/types';
import { t } from '../../i18n';
import { joinList, sizeWords } from '../../i18n/list';
import { boardClass, columnSpan, isArranged, orderWidgets } from '../dashboards/grid';
import { boardSegments, tabWidgets } from '../dashboards/tabs';
import { COLUMNS, HALF } from '../dashboards/units';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { HeadingCard, TextCard } from '../dashboards/TextCards';
import { arrangedRow, editedRow } from './boardRow';
import { cardListTitle } from './cardLabels';
import { GhostCell } from './PreviewBoard';
import type { TextForm } from './textCardInput';
import { useRowUnit } from './useRowUnit';

/** The cards that share the edited card's board: the segment it sits in, or the last one for a new card. */
function neighboursOf(cards: readonly Widget[], widgetId: number | null): Widget[] {
  const segments = boardSegments(cards).flatMap((segment) => (segment.kind === 'cards' ? [segment.widgets] : []));
  const last = cards.at(-1);
  const own = segments.find((segment) => segment.some((widget) => widget.id === widgetId));
  // A new card goes after the last card, which starts a segment of its own when that is a heading.
  return own ?? (last?.chart_type === 'heading' ? [] : (segments.at(-1) ?? []));
}

/** Whether the text is taller than the cell, so the cell would scroll. */
function useOverflows(cell: RefObject<HTMLElement | null>, drawn: boolean): boolean {
  const [over, setOver] = useState(false);
  useEffect(() => {
    const element = drawn ? cell.current : null;
    const content = element?.lastElementChild;
    if (element === null || element === undefined || content === null || content === undefined) {
      return undefined;
    }
    const measure = () => setOver(element.scrollHeight > element.clientHeight + 2);
    // The text grows inside a cell of fixed size, so it is the text that is watched, and the cell too.
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(content);
    return () => observer.disconnect();
  }, [cell, drawn]);
  return over;
}

interface TextPreviewProps {
  dashboard: DashboardView;
  /** null for a new card, which goes after the last one. */
  widgetId: number | null;
  form: TextForm;
}

function WhereLine({ form, tabName, beside, overflows }: { form: TextForm; tabName: string | null; beside: readonly Widget[]; overflows: boolean }) {
  const place = tabName === null ? t('editor.where') : t('text_editor.where_tab').replace('{name}', tabName);
  if (form.kind === 'heading') {
    return <span>{place} {t('text_editor.where_heading')}</span>;
  }
  let neighbours = t('editor.alone');
  if (form.width >= COLUMNS) {
    neighbours = t('editor.full_width');
  } else if (beside.length > 0) {
    neighbours = `${t('editor.beside')} ${joinList(beside.map(cardListTitle))}`;
  }
  return (
    <span className={overflows ? 'text-warn' : ''}>
      {place} {sizeWords(form.width, form.height)}
      {t('list.comma')}{' '}
      <span className="max-phone:hidden">{neighbours}.</span>
      <span className="hidden max-phone:inline">{t('text_editor.phone_text')}</span>
      {overflows && <span className="max-phone:hidden"> {t('text_editor.overflow')}</span>}
    </span>
  );
}

/** The text card at the board's own proportions, beside dimmed ghosts of its row; a heading between two ghost boards. */
export function TextPreview({ dashboard, widgetId, form }: TextPreviewProps) {
  const { board, unit } = useRowUnit();
  const cell = useRef<HTMLElement>(null);
  const layout = useBoardLayout();
  const text = form.kind === 'text';
  const overflows = useOverflows(cell, text);
  const tab = dashboard.tabs.find((item) => item.id === form.tab_id) ?? null;
  const cards = tabWidgets(orderWidgets(dashboard.widgets), tab);
  const neighbours = neighboursOf(cards, widgetId);
  // A card moved to another tab is not in that tab's cards yet, so it joins them like a new one.
  const own = (list: readonly Widget[]) => (list.some((widget) => widget.id === widgetId) ? widgetId : null);
  const row = isArranged(cards) ? arrangedRow(cards, own(cards), form.width) : editedRow(neighbours, own(neighbours), form.width);
  const beside = row.flatMap((item) => (item.widget === null ? [] : [item.widget]));
  const style = { '--board-row': `${String(unit)}px`, '--preview-row': `${String(unit)}px` } as CSSProperties;
  const body = form.text.trim() === '' ? t('text_editor.preview_empty') : form.text;
  const preview = { width: form.width, height: form.height, body, chart_type: 'text' } as const;

  return (
    <section aria-label={t('text_editor.preview')} className="flex flex-col gap-2.5 px-(--page-x) pt-2 pb-6 [--page-x:24px] max-phone:[--page-x:14px]">
      <p className="text-label text-muted">
        <WhereLine form={form} tabName={tab?.name ?? null} beside={beside} overflows={text && overflows} />
      </p>
      <div ref={board} style={style} className={text ? boardClass(layout) : ''}>
        {text ? (
          row.map((item, index) => {
            if (item.gap === true) {
              return <div key={`gap-${String(index)}`} aria-hidden="true" className={`max-phone:hidden ${columnSpan(item.width)}`} />;
            }
            return item.widget === null ? (
              <TextCard key="edited" ref={cell} widget={{ ...preview, width: form.width }} layout={layout} editTo={undefined} />
            ) : (
              <GhostCell key={item.widget.id} title={cardListTitle(item.widget)} type={item.widget.chart_type} width={item.width} height={form.height} layout={layout} />
            );
          })
        ) : (
          <HeadingGhosts layout={layout} text={form.heading} titles={cards.filter((widget) => widget.chart_type !== 'heading').slice(-3).map(cardListTitle)} />
        )}
      </div>
    </section>
  );
}

/** A heading previews between two ghost boards, so the break it makes shows. The rows are half height: the ghosts only mark the places. */
function HeadingGhosts({ layout, text, titles }: { layout: Layout; text: string; titles: readonly string[] }) {
  const style = { '--board-row': 'calc(var(--preview-row) / 2)' } as CSSProperties;
  return (
    <>
      <div style={style} className={boardClass(layout)}>
        <GhostCell title={titles[0] ?? ''} width={HALF} height={1} layout={layout} onPhone />
        <GhostCell title={titles[1] ?? ''} width={HALF} height={1} layout={layout} onPhone />
      </div>
      <HeadingCard text={text.trim() === '' ? t('text_editor.preview_heading_empty') : text} ghost={text.trim() === ''} />
      <div style={style} className={boardClass(layout)}>
        <GhostCell title={titles[2] ?? ''} width={COLUMNS} height={1} layout={layout} onPhone />
      </div>
    </>
  );
}

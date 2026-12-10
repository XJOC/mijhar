import type { Ref } from 'react';
import { Link } from 'react-router';

import type { Layout, Widget } from '../../api/types';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import type { Cell } from './arrange/placement';
import { placedProps, rowSpanClass, spanClass } from './grid';
import { RichText } from './RichText';
import { cellFrame } from './WidgetCard';

interface TextCardProps {
  /** What the cell draws; the editor's preview passes its unsaved card. */
  widget: Pick<Widget, 'width' | 'height' | 'body' | 'chart_type'>;
  layout: Layout;
  /** Set for admins: the text editor's address. */
  editTo: string | undefined;
  /** The cell itself, for the editor to see whether the text outgrew it. */
  ref?: Ref<HTMLElement>;
  /** The card's saved cell on an arranged tab. */
  place?: Cell | undefined;
}

// Hover and focus show the one action, as the query cards' tools do; touch screens show it always.
const EDIT_ACTION =
  'absolute end-2.5 top-2.5 grid size-tool place-items-center rounded-sm bg-inherit text-muted no-underline opacity-0 transition-opacity duration-150 ease-standard hover:bg-panel-2 hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100 max-phone:hidden';

/** A note on the board: a cell with no title, tools, or query, whose text came with the dashboard. */
export function TextCard({ widget, layout, editTo, ref, place }: TextCardProps) {
  const placed = placedProps(place);
  return (
    <section
      ref={ref}
      aria-label={t('text_card.label')}
      style={placed.style}
      className={`${placed.className} group relative min-h-0 min-w-0 overflow-auto max-phone:overflow-visible bg-panel px-4 pt-3.5 pb-4 transition-colors duration-150 ease-standard hover:bg-cell-hover ${cellFrame(layout)} ${spanClass(widget.width, widget.chart_type)} ${rowSpanClass(widget.height, widget.chart_type)}`}
    >
      {editTo !== undefined && (
        <Link data-card-tools="" to={editTo} aria-label={t('text_card.edit')} title={t('text_card.edit')} className={EDIT_ACTION}>
          <Icon name="edit" size={16} />
        </Link>
      )}
      <RichText source={widget.body ?? ''} />
    </section>
  );
}

/** A section's name between two boards. It has no cell, no tools, and no width of its own. */
export function HeadingCard({ text, ghost = false }: { text: string; /** The editor's preview, before anything is typed. */ ghost?: boolean }) {
  return (
    <h2
      className={`mt-6.5 mb-2.5 text-title leading-[1.45] text-balance first:mt-1 max-phone:mt-5.5 ${ghost ? 'font-normal text-muted' : 'font-semibold text-ink'}`}
    >
      {text}
    </h2>
  );
}

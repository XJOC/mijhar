import { Link } from 'react-router';

import type { Tab } from '../../api/types';
import { buttonClass } from '../../components/Button';
import { Icon, type IconName } from '../../components/icons';
import { popoverItemClass, Popover } from '../../components/Popover';
import { t, type MessageKey } from '../../i18n';

// Two lines to a row: the height must beat the one a menu row fixes.
const ENTRY = `${popoverItemClass} h-auto! min-h-10 py-1.5`;

interface AddEntry {
  glyph: IconName;
  label: MessageKey;
  hint: MessageKey;
  /** It reads a database, so it takes using one. */
  reads?: boolean;
  /** Where it is made; left out for the one that is picked in a dialog. */
  to?: string;
}

function entries(dashboardId: number, tab: Tab | null): AddEntry[] {
  const card = `/dashboards/${String(dashboardId)}/cards/new`;
  const tabQuery = tab === null ? '' : `tab=${String(tab.id)}`;
  const and = tabQuery === '' ? '' : `&${tabQuery}`;
  return [
    { glyph: 'line', label: 'tabs.add_card_query', hint: 'tabs.add_card_query_hint', reads: true, to: tabQuery === '' ? card : `${card}?${tabQuery}` },
    { glyph: 'bookmark', label: 'question.add_saved', hint: 'question.add_saved_hint', reads: true },
    { glyph: 'text', label: 'tabs.add_card_text', hint: 'tabs.add_card_text_hint', to: `${card}?kind=text${and}` },
    { glyph: 'heading', label: 'tabs.add_card_heading', hint: 'tabs.add_card_heading_hint', to: `${card}?kind=heading${and}` },
  ];
}

function EntryText({ label, hint }: { label: string; hint: string }) {
  return (
    <span className="flex flex-col text-start leading-[1.45]">
      {label}
      <span className="text-label-small text-muted">{hint}</span>
    </span>
  );
}

function Entry({ entry, locked, onPick }: { entry: AddEntry; locked: boolean; onPick: () => void }) {
  // With no database to use, what reads one says why instead of opening.
  if (locked) {
    return (
      <button type="button" aria-disabled="true" className={`${ENTRY} text-muted`}>
        <Icon name="lock" className="text-muted" />
        <EntryText label={t(entry.label)} hint={t('build.none_used')} />
      </button>
    );
  }
  const words = <EntryText label={t(entry.label)} hint={t(entry.hint)} />;
  if (entry.to === undefined) {
    return (
      <button type="button" onClick={onPick} className={ENTRY}>
        <Icon name={entry.glyph} className="text-muted" />
        {words}
      </button>
    );
  }
  return (
    <Link to={entry.to} onClick={onPick} className={`${ENTRY} no-underline`}>
      <Icon name={entry.glyph} className="text-muted" />
      {words}
    </Link>
  );
}

interface AddCardMenuProps {
  dashboardId: number;
  tab: Tab | null;
  /** The person uses no database, so only text and headings are theirs to add. */
  noDatabase: boolean;
  onAddQuestion: () => void;
}

/** The region's one primary action: a query card, a saved question, a text, or a heading, added to the open tab. */
export function AddCardMenu({ dashboardId, tab, noDatabase, onAddQuestion }: AddCardMenuProps) {
  return (
    <Popover
      align="end"
      triggerClassName={buttonClass('primary')}
      trigger={
        <>
          <Icon name="plus" size={16} />
          {tab === null ? t('widgets.add') : t('tabs.add_card_to_tab')}
        </>
      }
    >
      {(close) => (
        <div className="w-65">
          {entries(dashboardId, tab).map((entry) => (
            <Entry
              key={entry.label}
              entry={entry}
              locked={noDatabase && entry.reads === true}
              onPick={() => {
                close();
                if (entry.to === undefined) {
                  onAddQuestion();
                }
              }}
            />
          ))}
        </div>
      )}
    </Popover>
  );
}

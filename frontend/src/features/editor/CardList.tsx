import type { QueryKey } from '@tanstack/react-query';
import { Link } from 'react-router';

import { apiSend } from '../../api/client';
import type { DashboardView, Tab, Widget } from '../../api/types';
import { RequestError } from '../../components/form';
import { Icon, type IconName } from '../../components/icons';
import { popoverItemClass, Popover } from '../../components/Popover';
import { buttonClass } from '../../components/Button';
import { t } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { settleSize } from '../dashboards/arrange/resize';
import { isArranged, orderWidgets } from '../dashboards/grid';
import { tabWidgets } from '../dashboards/tabs';
import { dashboardQueryKey } from '../dashboards/useDashboard';
import { useWorkspaceTree, WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { cardListTitle } from './cardLabels';
import type { TabStatus } from './useTabActions';
import { sentCard } from './widgetInput';
import { WidgetRow } from './WidgetRow';
import { moveToTab, moveWidget, type WidgetChange } from './widgetList';

interface AddEntry {
  glyph: IconName;
  label: 'tabs.add_card_query' | 'tabs.add_card_text' | 'tabs.add_card_heading';
  hint: 'tabs.add_card_query_hint' | 'tabs.add_card_text_hint' | 'tabs.add_card_heading_hint';
  to: (dashboardId: number, tabQuery: string) => string;
}

const ADD_ENTRIES: readonly AddEntry[] = [
  { glyph: 'line', label: 'tabs.add_card_query', hint: 'tabs.add_card_query_hint', to: (id, tab) => `/dashboards/${String(id)}/cards/new${tab === '' ? '' : `?${tab}`}` },
  { glyph: 'text', label: 'tabs.add_card_text', hint: 'tabs.add_card_text_hint', to: (id, tab) => `/dashboards/${String(id)}/cards/new?kind=text${tab === '' ? '' : `&${tab}`}` },
  { glyph: 'heading', label: 'tabs.add_card_heading', hint: 'tabs.add_card_heading_hint', to: (id, tab) => `/dashboards/${String(id)}/cards/new?kind=heading${tab === '' ? '' : `&${tab}`}` },
];

const ENTRY = `${popoverItemClass} h-auto min-h-10 py-1.5`;

function EntryText({ label, hint }: { label: string; hint: string }) {
  return (
    <span className="flex flex-col text-start leading-[1.45]">
      {label}
      <span className="text-label-small text-muted">{hint}</span>
    </span>
  );
}

/** The databases the person's role uses, by id; the admin uses every one, so theirs are not asked. */
function useUsedDatabases(): ReadonlySet<number> {
  const tree = useWorkspaceTree();
  return new Set(tree.data?.databases.map((database) => database.id));
}

/** The region's one primary action: a query card, a text, or a heading, added to the open tab. */
function AddCardMenu({ dashboardId, tab, noDatabase }: { dashboardId: number; tab: Tab | null; noDatabase: boolean }) {
  const tabQuery = tab === null ? '' : `tab=${String(tab.id)}`;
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
          {ADD_ENTRIES.map((entry) => {
            // A query card reads a database; with none to use, only text and headings are theirs to add.
            const locked = noDatabase && entry.label === 'tabs.add_card_query';
            const words = <EntryText label={t(entry.label)} hint={t(locked ? 'build.none_used' : entry.hint)} />;
            if (locked) {
              return (
                <button key={entry.label} type="button" aria-disabled="true" className={`${ENTRY} text-muted`}>
                  <Icon name="lock" className="text-muted" />
                  {words}
                </button>
              );
            }
            return (
              <Link key={entry.label} to={entry.to(dashboardId, tabQuery)} onClick={close} className={`${ENTRY} no-underline`}>
                <Icon name={entry.glyph} className="text-muted" />
                {words}
              </Link>
            );
          })}
        </div>
      )}
    </Popover>
  );
}

/** Where an arranged tab's cards are moved, since the list cannot. */
function ArrangedHint({ dashboardId, tab }: { dashboardId: number; tab: Tab | null }) {
  return (
    <p className="text-label text-muted">
      {t('widgets.arranged_hint')}{' '}
      <Link to={`/dashboards/${String(dashboardId)}/arrange${tab === null ? '' : `?tab=${String(tab.id)}`}`} className="text-accent-text max-phone:inline-block">
        {t('arrange.menu')}
      </Link>
    </p>
  );
}

interface CardListProps {
  dashboard: DashboardView;
  /** The open tab; null on a dashboard without tabs. */
  tab: Tab | null;
  admin: boolean;
  onStatus: (status: TabStatus | null) => void;
}

/** Sends the cards a move or a size changed. */
function useSaveChanges(dashboard: DashboardView, admin: boolean, invalidate: readonly QueryKey[]) {
  return useAdminMutation(
    (changes: WidgetChange[]) =>
      Promise.all(
        changes.map(async (change) => {
          // Only a size choice changes the size, and it comes alone.
          await settleSize(dashboard.id, dashboard.widgets, change.id, change.body);
          // A move or a size sends the card whole, so it goes by the same rules as a save.
          const body = 'builder' in change.body ? sentCard(change.body, admin ? 'admin' : 'uses') : change.body;
          return apiSend<Widget>('PUT', `/admin/widgets/${String(change.id)}`, body);
        }),
      ),
    invalidate,
  );
}

/** The cards of the open tab in the order the viewer sees them, with the way to add one. */
export function CardList({ dashboard, tab, admin, onStatus }: CardListProps) {
  const invalidate = [dashboardQueryKey(dashboard.id), WORKSPACE_TREE_KEY];
  const save = useSaveChanges(dashboard, admin, invalidate);
  const ordered = orderWidgets(dashboard.widgets);
  const widgets = tabWidgets(ordered, tab);
  const used = useUsedDatabases();
  const foreign = (widget: Widget) => !admin && widget.project_id !== null && !used.has(widget.project_id);
  // An arranged tab's order is its places, which the server keeps: moving up and down would do nothing.
  const arranged = isArranged(widgets);
  // A move renumbers the cards it passes, so one that would write to a locked card is not offered.
  const writesLocked = (index: number, step: -1 | 1) =>
    moveWidget(widgets, index, step).some((change) => widgets.some((widget) => widget.id === change.id && widget.locked === true));

  function moveTo(widget: Widget, target: Tab) {
    save.mutate([moveToTab(widget, target, tabWidgets(ordered, target))], {
      onSuccess: () => onStatus({ kind: 'ok', text: t('tabs.card_moved').replace('{card}', cardListTitle(widget)).replace('{tab}', target.name) }),
      onError: () => onStatus(null),
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h3 className="text-control font-semibold">
          {tab === null ? t('tabs.cards_all') : t('tabs.cards_of').replace('{name}', tab.name)}
          <span className="ms-1.5 font-mono text-mono-small font-normal text-muted">{widgets.length}</span>
        </h3>
        <AddCardMenu dashboardId={dashboard.id} tab={tab} noDatabase={!admin && used.size === 0} />
      </div>
      {widgets.length === 0 ? (
        <p className="text-control text-muted">{tab === null ? t('widgets.empty') : t('tabs.empty_list').replace('{name}', tab.name)}</p>
      ) : (
        <ol className="flex flex-col divide-y divide-seam">
          {widgets.map((widget, index) => (
            <WidgetRow
              key={widget.id}
              widget={widget}
              tabs={dashboard.tabs}
              invalidate={invalidate}
              foreign={foreign(widget)}
              first={index === 0 || writesLocked(index, -1)}
              last={index === widgets.length - 1 || writesLocked(index, 1)}
              saving={save.isPending}
              movable={!arranged}
              onSave={(changes) => save.mutate(changes)}
              onMove={(step) => save.mutate(moveWidget(widgets, index, step))}
              onMoveToTab={(target) => moveTo(widget, target)}
            />
          ))}
        </ol>
      )}
      {arranged && <ArrangedHint dashboardId={dashboard.id} tab={tab} />}
      <RequestError error={save.error} />
    </div>
  );
}

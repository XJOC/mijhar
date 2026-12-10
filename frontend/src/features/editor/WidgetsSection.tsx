import { useSearchParams } from 'react-router';

import type { DashboardView } from '../../api/types';
import { Button } from '../../components/Button';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { AdminSection } from '../admin/AdminPage';
import { resolveOpenTab, TAB_PARAM, tabWidgets, withOpenTab } from '../dashboards/tabs';
import { CardList } from './CardList';
import { DeleteTabPanel } from './DeleteTabPanel';
import { EditorTabStrip } from './EditorTabStrip';
import { useTabEditing } from './useTabEditing';

/** Says what was saved in up green, or why it was not in coral, and leaves its line free when there is nothing to say. */
function StatusLine({ status }: { status: { kind: 'ok' | 'bad'; text: string } | null }) {
  return (
    <p role="status" className={`min-h-5.5 text-label ${status?.kind === 'bad' ? 'text-down' : status?.kind === 'ok' ? 'text-up' : 'text-muted'}`}>
      {status?.text}
    </p>
  );
}

/** A dashboard without tabs: one board, and the way to split it into tabs. */
function Untabbed({ busy, onSplit }: { busy: boolean; onSplit: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-md border border-seam bg-panel px-3.5 py-3">
      <div>
        <p className="text-control text-ink-2">{t('tabs.untabbed')}</p>
        <p className="text-label text-muted">{t('tabs.untabbed_hint')}</p>
      </div>
      <Button disabled={busy} onClick={onSplit}>
        <Icon name="plus" size={16} />
        {t('tabs.split')}
      </Button>
    </div>
  );
}

/** The dashboard's tabs and the cards of the open one, saved as they change. */
export function WidgetsSection({ dashboard, admin }: { dashboard: DashboardView; admin: boolean }) {
  const [params, setParams] = useSearchParams();
  const { tab } = resolveOpenTab(dashboard.tabs, params.get(TAB_PARAM));
  const editing = useTabEditing(dashboard, (id) => setParams(withOpenTab(params, { id }), { replace: true }));
  const deleting = dashboard.tabs.find((item) => item.id === editing.deletingId);

  return (
    <AdminSection title={t('tabs.section_title')}>
      <p className="text-label text-muted">{t('tabs.section_hint')}</p>
      {tab === null ? (
        <Untabbed busy={editing.busy} onSplit={editing.splitTabs} />
      ) : (
        <EditorTabStrip
          tabs={dashboard.tabs}
          openId={tab.id}
          renamingId={editing.renamingId}
          busy={editing.busy}
          onOpen={(id) => setParams(withOpenTab(params, { id }), { replace: true })}
          onStartRename={editing.startRename}
          onRename={editing.rename}
          onCancelRename={editing.cancelRename}
          onAdd={editing.addTab}
          onReorder={editing.reorder}
          onDrop={editing.dropOn}
          onDelete={editing.askDelete}
        />
      )}
      <StatusLine status={editing.status} />
      {deleting !== undefined && (
        <DeleteTabPanel
          tab={deleting}
          others={dashboard.tabs.filter((item) => item.id !== deleting.id)}
          cardCount={tabWidgets(dashboard.widgets, deleting).length}
          // Deleting the cards with the tab would take their alerts with them.
          dropLocked={tabWidgets(dashboard.widgets, deleting).some((widget) => widget.locked === true)}
          pending={editing.busy}
          error={editing.error}
          onConfirm={(moveTo) => editing.remove(deleting, moveTo, tabWidgets(dashboard.widgets, deleting).length)}
          onCancel={editing.cancelDelete}
        />
      )}
      <CardList dashboard={dashboard} tab={tab} admin={admin} onStatus={editing.setStatus} />
    </AdminSection>
  );
}

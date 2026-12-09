import { lazy, Suspense, useId, useState, type KeyboardEvent, type ReactNode } from 'react';

import type { DashboardView, Schema } from '../../api/types';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { shownAxes } from './previewInput';
import { hasMarks } from './rowsSource';
import type { CardDraft } from './useCardDraft';

// The rows query's editor is the one part of the screen few cards use, so it loads when its tab opens.
const RowsSourcePanel = lazy(() => import('./RowsSourcePanel').then((module) => ({ default: module.RowsSourcePanel })));

type TabId = 'sql' | 'rows';

const TAB =
  'border-b-2 border-transparent pt-2.5 pb-2.25 text-control text-muted transition-colors duration-150 ease-standard hover:text-ink aria-selected:border-accent aria-selected:font-medium aria-selected:text-ink';

interface SourceTabsProps {
  /** The card's own query panel. */
  sql: ReactNode;
  dashboard: DashboardView;
  draft: CardDraft;
  schema: Schema | undefined;
}

/**
 * "استعلام البطاقة" and "الصفوف عند النقر" over the SQL area (ARIA tabs). A
 * card whose type has no marks and no rows query shows its query alone, as before.
 */
export function SourceTabs({ sql, dashboard, draft, schema }: SourceTabsProps) {
  const [tab, setTab] = useState<TabId>('sql');
  const id = useId();
  const { form, setForm, preview } = draft;
  if (!hasMarks(form.chart_type) && form.rows_sql.trim() === '') {
    return <>{sql}</>;
  }

  function onKey(event: KeyboardEvent) {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const next = tab === 'sql' ? 'rows' : 'sql';
      setTab(next);
      document.getElementById(`${id}-${next}-tab`)?.focus();
    }
  }
  const button = (which: TabId, label: string, mark: boolean) => (
    <button
      type="button"
      role="tab"
      id={`${id}-${which}-tab`}
      aria-selected={tab === which}
      aria-controls={`${id}-${which}`}
      tabIndex={tab === which ? 0 : -1}
      onClick={() => setTab(which)}
      onKeyDown={onKey}
      className={TAB}
    >
      {label}
      {mark && <span aria-hidden="true" className="ms-1.5 inline-block size-1.5 rounded-full bg-accent align-middle" />}
    </button>
  );

  return (
    <div className="flex flex-col max-phone:order-4">
      <div role="tablist" aria-label={t('editor.source_tabs')} className="flex gap-5 border-b border-seam px-6 max-sheet:px-4.5 max-phone:px-3.5">
        {button('sql', t('editor.sql_tab'), false)}
        {button('rows', t('editor.rows_tab'), form.rows_sql.trim() !== '')}
      </div>
      <div role="tabpanel" id={`${id}-sql`} aria-labelledby={`${id}-sql-tab`} hidden={tab !== 'sql'}>
        {sql}
      </div>
      <div role="tabpanel" id={`${id}-rows`} aria-labelledby={`${id}-rows-tab`} hidden={tab !== 'rows'}>
        {tab === 'rows' && (
          <Suspense fallback={<div className="px-6 py-3"><Skeleton lines={4} /></div>}>
            <RowsSourcePanel
              sql={form.rows_sql}
              onSql={(rows_sql) => setForm((current) => ({ ...current, rows_sql }))}
              projectId={form.project_id}
              filters={dashboard.filters}
              values={draft.values}
              schema={schema}
              column={shownAxes(preview.lastGood?.result ?? null, form.chart_type, form.visual_config).visual.x}
            />
          </Suspense>
        )}
      </div>
    </div>
  );
}

import { lazy, Suspense, useId, type KeyboardEvent, type ReactNode } from 'react';

import type { Schema } from '../../api/types';
import { Skeleton } from '../../components/Skeleton';
import { language } from '../../i18n';
import { useSubjectText } from '../questions/words';
import { formatNumber } from '../dashboards/charts/format';
import { shownAxes } from './previewInput';
import { hasMarks } from './rowsSource';
import type { CardDraft } from './useCardDraft';

// The rows query's editor is the one part of the screen few cards use, so it loads when its tab opens.
const RowsSourcePanel = lazy(() => import('./RowsSourcePanel').then((module) => ({ default: module.RowsSourcePanel })));

export type SourceTab = 'sql' | 'extra' | 'rows';

/** A tab of the host's own, between the query and the rows. */
export interface SourceExtra {
  label: string;
  /** Shown beside the label; zero shows none. */
  count: number;
  panel: ReactNode;
}

const TAB =
  'border-b-2 border-transparent pt-2.5 pb-2.25 text-control whitespace-nowrap text-muted transition-colors duration-150 ease-standard hover:text-ink aria-selected:border-accent aria-selected:font-medium aria-selected:text-ink';

/** The tab a key moves to; the arrows follow the reading direction. */
export function steppedTab(tabs: readonly SourceTab[], current: SourceTab, key: string, rtl: boolean): SourceTab | null {
  const step: Record<string, number> = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 };
  const at = tabs.indexOf(current);
  if (key === 'Home' || key === 'End') {
    return tabs[key === 'Home' ? 0 : tabs.length - 1] ?? null;
  }
  const by = step[key];
  return by === undefined ? null : (tabs[(at + by + tabs.length) % tabs.length] ?? null);
}

interface SourceTabsProps {
  /** The card's own query panel. */
  sql: ReactNode;
  draft: CardDraft;
  schema: Schema | undefined;
  tab: SourceTab;
  onTab: (tab: SourceTab) => void;
  extra?: SourceExtra | undefined;
}

/** Under the editor, the query behind a clicked mark; it loads with its tab. */
function RowsPanel({ draft, schema }: Pick<SourceTabsProps, 'draft' | 'schema'>) {
  const { form, setForm, preview, filters, values } = draft;
  return (
    <Suspense fallback={<div className="px-6 py-3"><Skeleton lines={4} /></div>}>
      <RowsSourcePanel
        sql={form.rows_sql}
        onSql={(rows_sql) => setForm((current) => ({ ...current, rows_sql }))}
        projectId={form.project_id}
        filters={filters}
        values={values}
        schema={schema}
        column={shownAxes(preview.lastGood?.result ?? null, form.chart_type, form.visual_config).visual.x}
      />
    </Suspense>
  );
}

/** A tab's word, with how many the host's own holds, or the dot that says a rows query is written. */
function TabLabel({ tab, extra, written }: { tab: SourceTab; extra: SourceExtra | undefined; written: boolean }) {
  const words = useSubjectText();
  if (tab === 'extra') {
    return (
      <>
        {extra?.label}
        {extra !== undefined && extra.count > 0 && <span className="ms-1.5 font-mono text-mono-small text-muted">{formatNumber(extra.count)}</span>}
      </>
    );
  }
  return (
    <>
      {words(tab === 'sql' ? 'editor.sql_tab' : 'editor.rows_tab')}
      {tab === 'rows' && written && <span aria-hidden="true" className="ms-1.5 inline-block size-1.5 rounded-full bg-accent align-middle" />}
    </>
  );
}

/**
 * "استعلام البطاقة" and "الصفوف عند النقر" over the SQL area (ARIA tabs), with the host's own tab between them. A
 * card whose type has no marks and no rows query, and a host with no tab of its own, shows the query alone.
 */
export function SourceTabs({ sql, draft, schema, tab, onTab, extra }: SourceTabsProps) {
  const words = useSubjectText();
  const id = useId();
  const { form } = draft;
  const rows = !draft.builder.limited && (hasMarks(form.chart_type) || form.rows_sql.trim() !== '');
  const tabs: SourceTab[] = ['sql', ...(extra === undefined ? [] : ['extra' as const]), ...(rows ? ['rows' as const] : [])];
  if (tabs.length === 1) {
    return <>{sql}</>;
  }
  const open = tabs.includes(tab) ? tab : 'sql';

  function onKey(event: KeyboardEvent) {
    const next = steppedTab(tabs, open, event.key, language.dir === 'rtl');
    if (next !== null) {
      event.preventDefault();
      onTab(next);
      document.getElementById(`${id}-${next}-tab`)?.focus();
    }
  }

  return (
    <div className={draft.builder.active ? 'flex shrink-0 flex-col' : 'flex flex-col max-phone:order-4'}>
      <div role="tablist" aria-label={words('editor.source_tabs')} className="flex gap-5 overflow-x-auto border-b border-seam px-6 max-sheet:px-4.5 max-phone:px-3.5">
        {tabs.map((which) => (
          <button
            key={which}
            type="button"
            role="tab"
            id={`${id}-${which}-tab`}
            aria-selected={open === which}
            aria-controls={`${id}-${which}`}
            tabIndex={open === which ? 0 : -1}
            onClick={() => onTab(which)}
            onKeyDown={onKey}
            className={TAB}
          >
            <TabLabel tab={which} extra={extra} written={form.rows_sql.trim() !== ''} />
          </button>
        ))}
      </div>
      {tabs.map((which) => (
        <div key={which} role="tabpanel" id={`${id}-${which}`} aria-labelledby={`${id}-${which}-tab`} hidden={open !== which}>
          {which === 'sql' && sql}
          {which === 'extra' && extra?.panel}
          {which === 'rows' && open === 'rows' && <RowsPanel draft={draft} schema={schema} />}
        </div>
      ))}
    </div>
  );
}

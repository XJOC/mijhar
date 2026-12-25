import { lazy, Suspense, useId, type ReactNode } from 'react';

import type { Schema } from '../../api/types';
import { Button } from '../../components/Button';
import { Icon } from '../../components/icons';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import { useSubjectText } from '../questions/words';
import { EditorTabs, tabPanel } from './EditorTabs';
import { plotSettings } from './plotSettings';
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

interface SourceProps {
  draft: CardDraft;
  schema: Schema | undefined;
  tab: SourceTab;
  onTab: (tab: SourceTab) => void;
  extra?: SourceExtra | undefined;
}

/** Under the editor, the query behind a clicked mark; it loads with its tab. */
function RowsPanel({ draft, schema }: Pick<SourceProps, 'draft' | 'schema'>) {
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
        split={plotSettings(form.chart_type, form.visual_config).col_col}
      />
    </Suspense>
  );
}

/** The rows behind a mark are offered by a type with marks, or once a rows query is written. */
export function rowsOffered({ builder, form }: CardDraft): boolean {
  return !builder.limited && (hasMarks(form.chart_type) || form.rows_sql.trim() !== '');
}

/**
 * On the builder's desk, where there are no tabs: the panel "المزيد" opened, with its name and a way to close it. The
 * host holds which one, so a refused save can open the filters.
 */
export function SourceDrawer({ draft, schema, tab, onTab, extra }: SourceProps) {
  const words = useSubjectText();
  const shown = tab === 'extra' && extra !== undefined ? 'extra' : tab === 'rows' && rowsOffered(draft) ? 'rows' : null;
  if (shown === null) return null;
  const title = shown === 'extra' ? extra?.label : words('editor.rows_tab');
  return (
    <section aria-label={title} className="shrink-0 border-b border-seam bg-panel">
      <div className="flex items-center justify-between gap-3 border-b border-seam px-4 py-1.5">
        <h2 className="text-control font-semibold">{title}</h2>
        <Button autoFocus onClick={() => onTab('sql')} className="border-transparent">
          <Icon name="close" size={16} />{t('action.close')}
        </Button>
      </div>
      {shown === 'extra' ? extra?.panel : <RowsPanel draft={draft} schema={schema} />}
    </section>
  );
}

/** A tab's word, with how many the host's own holds, or the dot that says a rows query is written. */
function TabLabel({ tab, extra, written }: { tab: SourceTab; extra: SourceExtra | undefined; written: boolean }) {
  const words = useSubjectText();
  if (tab === 'extra') {
    return (
      <>
        {extra?.label}
        {extra !== undefined && extra.count > 0 && <span className="font-figure text-figure-small text-muted">{formatNumber(extra.count)}</span>}
      </>
    );
  }
  return (
    <>
      {words(tab === 'sql' ? 'editor.sql_tab' : 'editor.rows_tab')}
      {tab === 'rows' && written && <span aria-hidden="true" className="inline-block size-1.5 rounded-full bg-accent" />}
    </>
  );
}

interface SourceTabsProps extends SourceProps {
  /** The question's own query. */
  sql: ReactNode;
  /** The run, at the end of the line of tabs. The rows query has its own. */
  run: ReactNode;
}

/**
 * What a SQL question is written with: its query, the host's own list, and the rows behind a mark. A card whose type
 * has no marks, on a host with no list of its own, has the query alone, named where the tabs would be.
 */
export function SourceTabs({ sql, run, draft, schema, tab, onTab, extra }: SourceTabsProps) {
  const words = useSubjectText();
  const id = useId();
  const written = draft.form.rows_sql.trim() !== '';
  const tabs: SourceTab[] = ['sql', ...(extra === undefined ? [] : ['extra' as const]), ...(rowsOffered(draft) ? ['rows' as const] : [])];
  const open = tabs.includes(tab) ? tab : 'sql';
  const alone = tabs.length === 1;
  return (
    <div className="shrink-0">
      {/* On phones a tab's own padding stands in for part of the line's, which leaves three tabs their one line. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-6 py-2 max-phone:px-1.5">
        {alone ? <h2 className="text-control font-semibold max-phone:px-2">{words('editor.sql_tab')}</h2> : (
          <EditorTabs id={id} label={words('editor.source_tabs')} open={open} onOpen={onTab}
            tabs={tabs.map((which) => ({ id: which, word: <TabLabel tab={which} extra={extra} written={written} /> }))} />
        )}
        {open !== 'rows' && <div className="ms-auto flex flex-wrap items-center gap-x-3 gap-y-1 max-phone:px-2">{run}</div>}
      </div>
      {tabs.map((which) => (
        <div key={which} {...(alone ? {} : tabPanel(id, which))} hidden={open !== which}>
          {which === 'sql' && sql}
          {which === 'extra' && extra?.panel}
          {which === 'rows' && open === 'rows' && <RowsPanel draft={draft} schema={schema} />}
        </div>
      ))}
    </div>
  );
}

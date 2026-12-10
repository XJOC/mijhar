import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';

import type { DashboardFilter, FilterValues, QueryResult, WorkspaceDatabase } from '../../api/types';
import { t, type MessageKey } from '../../i18n';
import { LockLine } from '../dashboards/Lock';
import { FilterField } from '../dashboards/FilterField';
import { BuilderSwitch, QuestionSide, SuggestionLine, type Side } from './BuilderSide';
import { ClickGroup } from './ClickGroup';
import { ColumnsGroup } from './ColumnsGroup';
import { SETTINGS_SELECT } from './columnControls';
import { HEIGHT_LABEL } from './layoutInput';
import { readerPreview } from './readerPreview';
import { Segmented } from './Segmented';
import { TypeTiles } from './TypeTiles';
import type { BuilderCard } from './useBuilderCard';
import { withType, type WidgetForm } from './widgetInput';
import { HEIGHTS, WIDTHS } from './widgetList';

interface SettingsColumnProps {
  form: WidgetForm;
  onForm: (form: WidgetForm) => void;
  isNew: boolean;
  databases: readonly WorkspaceDatabase[];
  onDatabase: (databaseId: number) => void;
  /** The saved card has rows an admin's query opens, which holds a builder's card on its database. */
  savedRows: boolean;
  /** At the foot of the column. */
  footer?: ReactNode;
  /** The last successful preview; null before one ran. */
  result: QueryResult | null;
  filters: readonly DashboardFilter[];
  values: FilterValues;
  onValues: (values: FilterValues) => void;
  onRun: () => void;
  builder: BuilderCard;
}

/** One group of the column under a 13px ink-2 heading, with a seam below. */
function SettingsGroup({ title, children }: { title: MessageKey; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 border-b border-seam px-4 pt-2.5 pb-3 last:border-b-0">
      <h2 className="text-label font-medium text-ink-2">{t(title)}</h2>
      {children}
    </section>
  );
}

/**
 * The dashboard's own filter chips, holding trial values for the preview.
 * Enter runs the preview instead of saving the card.
 */
function PreviewFilters({ filters, values, onValues, onRun }: Pick<SettingsColumnProps, 'filters' | 'values' | 'onValues' | 'onRun'>) {
  function runOnEnter(event: KeyboardEvent) {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
      event.preventDefault();
      onRun();
    }
  }
  return (
    <SettingsGroup title="editor.filter_values">
      <div onKeyDown={runOnEnter} className="flex flex-wrap gap-1.5">
        {filters.map((filter) => (
          <FilterField
            key={filter.name}
            filter={filter}
            value={values[filter.name] ?? []}
            onChange={(value) => onValues({ ...values, [filter.name]: value })}
          />
        ))}
      </div>
      <p className="text-label-small text-muted">{t('editor.filter_values_hint')}</p>
    </SettingsGroup>
  );
}

/** Under the size controls, the sizes the type suits. It never changes the size by itself. */
function FitHint({ type }: { type: WidgetForm['chart_type'] }) {
  return <p className="text-label-small text-muted">{t('editor.fit').replace('{text}', t(`editor.fit.${type}`))}</p>;
}

/** The sentence the card gives assistive technology, so an admin sees what a screen-reader user hears. */
function ReaderGroup({ form, result }: { form: WidgetForm; result: QueryResult | null }) {
  const preview = readerPreview(form.chart_type, form.title.trim() === '' ? t('widgets.new_title') : form.title, result, form.visual_config);
  if (preview.kind === 'none') {
    return null;
  }
  return (
    <SettingsGroup title="editor.reader">
      <p className="rounded-md border border-seam bg-bg px-2.5 py-2 text-label text-ink-2">{preview.kind === 'sentence' ? preview.text : t('editor.reader_none')}</p>
      <p className="text-label-small text-muted">{t('editor.reader_hint')}</p>
    </SettingsGroup>
  );
}

interface DatabaseGroupProps {
  value: number;
  databases: readonly WorkspaceDatabase[];
  onChange: (id: number) => void;
  /** The list holds only what this person browses, and says so. */
  browsedOnly?: boolean;
  /** Why the card stays on its database. */
  held: string | undefined;
}

/**
 * The database the card reads (PROJECT_PLAN 2.13). One that is off stays in
 * the list, marked, so a card already on it opens as it is; its preview then
 * says why it does not run.
 */
function DatabaseGroup({ value, databases, onChange, browsedOnly = false, held }: DatabaseGroupProps) {
  const id = useId();
  return (
    <section className="flex flex-col gap-2 border-b border-seam px-4 pt-2.5 pb-3">
      <label htmlFor={id} className="text-label font-medium text-ink-2">
        {t('editor.database')}
      </label>
      <select id={id} value={value} disabled={held !== undefined} onChange={(event) => onChange(Number(event.target.value))} className={SETTINGS_SELECT}>
        {databases.map((database) => (
          <option key={database.id} value={database.id}>
            {database.is_active ? database.name : `${database.name} (${t('projects.inactive')})`}
          </option>
        ))}
      </select>
      {browsedOnly && held === undefined && <p className="text-label-small text-muted">{t('build.databases_browsed')}</p>}
      {held !== undefined && <LockLine>{held}</LockLine>}
    </section>
  );
}

/** The groups of the display side, which is the whole column of a SQL card. */
function DisplayGroups({ form, onForm, isNew, databases, onDatabase, result, filters, values, onValues, onRun, builder, savedRows, footer }: SettingsColumnProps) {
  return (
    <>
      {/* Someone who writes no SQL picks a database with the question, and with looks alone has none to pick. */}
      {builder.writesSql && <DatabaseGroup value={form.project_id} databases={databases} onChange={onDatabase} held={undefined} />}
      <SettingsGroup title="widgets.chart_type">
        <TypeTiles value={form.chart_type} onChange={(type) => onForm(withType(form, type, isNew))} />
        {builder.active && <SuggestionLine builder={builder} form={form} />}
      </SettingsGroup>
      <ColumnsGroup
        type={form.chart_type}
        visual={form.visual_config}
        result={result}
        onVisual={(visual_config) => onForm({ ...form, visual_config })}
      />
      <ClickGroup
        type={form.chart_type}
        visual={form.visual_config}
        onVisual={(visual_config) => onForm({ ...form, visual_config })}
        result={result}
        filters={filters}
        // Someone who writes no SQL is not sent the rows query, only that there is one.
        hasRows={builder.writesSql ? form.rows_sql.trim() !== '' : savedRows}
      />
      <SettingsGroup title="editor.size">
        <Segmented
          label={t('widgets.width')}
          value={form.width}
          options={WIDTHS}
          optionLabel={String}
          optionName={(width) => t('editor.width_of').replace('{count}', String(width))}
          onChange={(width) => onForm({ ...form, width })}
        />
        <Segmented
          label={t('widgets.height')}
          value={form.height}
          options={HEIGHTS}
          optionLabel={(height) => t(HEIGHT_LABEL[height] ?? 'widgets.height_medium')}
          onChange={(height) => onForm({ ...form, height })}
        />
        <FitHint type={form.chart_type} />
      </SettingsGroup>
      {filters.length > 0 && <PreviewFilters filters={filters} values={values} onValues={onValues} onRun={onRun} />}
      <ReaderGroup form={form} result={result} />
      {footer}
    </>
  );
}

/**
 * The fixed column at inline-start. A SQL card shows the display groups. A builder card heads them with
 * "السؤال / العرض" and shows the four steps of the question under the first.
 */
export function SettingsColumn(props: SettingsColumnProps) {
  const { builder, filters, form } = props;
  const [side, setSide] = useState<Side>('question');
  return (
    <aside
      aria-label={t('editor.settings')}
      className="overflow-auto border-e border-seam bg-panel max-phone:order-3 max-phone:overflow-visible max-phone:border-y max-phone:border-e-0"
    >
      {builder.active && <BuilderSwitch side={side} onSide={setSide} />}
      {builder.active && side === 'question' ? (
        <>
          {/* For someone who writes no SQL the database heads the question: it holds only what they browse. */}
          {!builder.writesSql && (
            <DatabaseGroup
              value={form.project_id}
              databases={props.databases}
              onChange={props.onDatabase}
              browsedOnly
              held={props.savedRows ? t('lock.rows_database') : undefined}
            />
          )}
          <QuestionSide builder={builder} filters={filters} projectId={form.project_id} />
        </>
      ) : (
        <DisplayGroups {...props} onForm={builder.active ? builder.onUserForm : props.onForm} />
      )}
    </aside>
  );
}

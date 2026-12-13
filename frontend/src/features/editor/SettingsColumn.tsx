import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';

import type { DashboardFilter, FilterValues, QueryResult, WorkspaceDatabase } from '../../api/types';
import { t, type MessageKey } from '../../i18n';
import { FilterField } from '../dashboards/FilterField';
import { useSubjectText } from '../questions/words';
import { BuilderSwitch, QuestionSide, SuggestionLine, type Side } from './BuilderSide';
import { ClickGroup } from './ClickGroup';
import { ColumnsGroup } from './ColumnsGroup';
import { SETTINGS_SELECT } from './columnControls';
import { HEIGHT_LABEL } from './layoutInput';
import { readerPreview } from './readerPreview';
import { Segmented } from './Segmented';
import { TypeTiles } from './TypeTiles';
import type { BuilderCard, CardAccess } from './useBuilderCard';
import { withType, type WidgetForm } from './widgetInput';
import { HEIGHTS, WIDTHS } from './widgetList';

interface SettingsColumnProps {
  form: WidgetForm;
  onForm: (form: WidgetForm) => void;
  isNew: boolean;
  databases: readonly WorkspaceDatabase[];
  onDatabase: (databaseId: number) => void;
  access: CardAccess;
  /** The saved card has a rows source, which someone who is not sent it cannot see. */
  savedRows: boolean;
  /** At the foot of the column. */
  footer?: ReactNode;
  /** A card has a size on its board; a question has none. */
  sized: boolean;
  /** Offer the click switch. */
  clicks: boolean;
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
  const words = useSubjectText();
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
      <p className="text-label-small text-muted">{words('editor.filter_values_hint')}</p>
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
  /** The list holds only what this person's role uses, and says so. */
  usedOnly?: boolean;
}

/**
 * The database the card reads (PROJECT_PLAN 2.13). One that is off stays in
 * the list, marked, so a card already on it opens as it is; its preview then
 * says why it does not run.
 */
function DatabaseGroup({ value, databases, onChange, usedOnly = false }: DatabaseGroupProps) {
  const id = useId();
  return (
    <section className="flex flex-col gap-2 border-b border-seam px-4 pt-2.5 pb-3">
      <label htmlFor={id} className="text-label font-medium text-ink-2">
        {t('editor.database')}
      </label>
      <select id={id} value={value} onChange={(event) => onChange(Number(event.target.value))} className={SETTINGS_SELECT}>
        {databases.map((database) => (
          <option key={database.id} value={database.id}>
            {database.is_active ? database.name : `${database.name} (${t('projects.inactive')})`}
          </option>
        ))}
      </select>
      {usedOnly && <p className="text-label-small text-muted">{t('build.databases_used')}</p>}
    </section>
  );
}

/** The card's width and height on the board, with the sizes its type suits. */
function SizeGroup({ form, onForm }: Pick<SettingsColumnProps, 'form' | 'onForm'>) {
  return (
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
  );
}

/** The groups of the display side, which is the whole column of a SQL card. */
function DisplayGroups(props: SettingsColumnProps) {
  const { form, onForm, isNew, databases, onDatabase, access, result, filters, values, onValues, onRun, builder, savedRows, footer } = props;
  return (
    <>
      {/* With looks alone there is no database to pick; a question's own side already has it for who is not the admin. */}
      {access !== 'looks' && (access === 'admin' || !builder.active) && <DatabaseGroup value={form.project_id} databases={databases} onChange={onDatabase} />}
      <SettingsGroup title="widgets.chart_type">
        <TypeTiles result={result} value={form.chart_type} onChange={(type) => onForm(withType(form, type, isNew, result))} />
        {builder.active && <SuggestionLine builder={builder} form={form} />}
      </SettingsGroup>
      <ColumnsGroup
        type={form.chart_type}
        visual={form.visual_config}
        result={result}
        onVisual={(visual_config) => onForm({ ...form, visual_config })}
      />
      {props.clicks && (
        <ClickGroup
          access={access}
          type={form.chart_type}
          visual={form.visual_config}
          onVisual={(visual_config) => onForm({ ...form, visual_config })}
          result={result}
          filters={filters}
          // Of a card on a database they do not use, the person is told only that there is a rows source.
          hasRows={access === 'looks' ? savedRows : form.rows_sql.trim() !== ''}
        />
      )}
      {props.sized && <SizeGroup form={form} onForm={onForm} />}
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
  const { builder, filters, form, access } = props;
  const [side, setSide] = useState<Side>('question');
  const words = useSubjectText();
  return (
    <aside
      aria-label={words('editor.settings')}
      className="overflow-auto border-e border-seam bg-panel max-phone:order-3 max-phone:overflow-visible max-phone:border-y max-phone:border-e-0"
    >
      {builder.active && <BuilderSwitch side={side} onSide={setSide} />}
      {builder.active && side === 'question' ? (
        <>
          {/* For who is not the admin the database heads the question: it holds only what their role uses. */}
          {access !== 'admin' && <DatabaseGroup value={form.project_id} databases={props.databases} onChange={props.onDatabase} usedOnly />}
          <QuestionSide builder={builder} filters={filters} projectId={form.project_id} />
        </>
      ) : (
        <DisplayGroups {...props} onForm={builder.active ? builder.onUserForm : props.onForm} />
      )}
    </aside>
  );
}

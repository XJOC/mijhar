import { useId, type KeyboardEvent, type ReactNode } from 'react';

import type { DashboardFilter, FilterValues, QueryResult, WorkspaceDatabase } from '../../api/types';
import { t, type MessageKey } from '../../i18n';
import { FilterField } from '../dashboards/FilterField';
import { useSubjectText } from '../questions/words';
import { SuggestionLine } from './BuilderSide';
import { ClickGroup } from './ClickGroup';
import { ColumnsGroup } from './ColumnsGroup';
import { SETTINGS_SELECT } from './columnControls';
import { HEIGHT_LABEL } from './layoutInput';
import { usesBuilderSummary } from './previewInput';
import { readerPreview } from './readerPreview';
import { Segmented } from './Segmented';
import { TypeTiles } from './TypeTiles';
import type { BuilderCard, CardAccess } from './useBuilderCard';
import { summaryBuilder, withType, withVisual, type WidgetForm } from './widgetInput';
import { HEIGHTS } from './widgetList';
import { WidthPicker } from './WidthPicker';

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
  /** The groups alone, inside the desk's side panel. */
  bare?: boolean;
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
      <div
        onKeyDown={runOnEnter}
        className="flex flex-wrap gap-1.5 max-phone:[&>label]:basis-auto max-phone:[&>label]:h-auto max-phone:[&>label]:min-h-11
          max-phone:[&>label>span]:whitespace-normal max-phone:[&>label>span]:wrap-anywhere"
      >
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
  /** One line, label and select side by side: the head of the desk's side panel. */
  inline?: boolean;
}

/**
 * The database the card reads (PROJECT_PLAN 2.13). One that is off stays in
 * the list, marked, so a card already on it opens as it is; its preview then
 * says why it does not run.
 */
export function DatabaseGroup({ value, databases, onChange, usedOnly = false, inline = false }: DatabaseGroupProps) {
  const id = useId();
  return (
    <section className={inline ? 'flex shrink-0 items-center gap-2 border-b border-seam px-4 py-0.5 max-phone:px-3.5 max-phone:py-1' : 'flex flex-col gap-2 border-b border-seam px-4 pt-2.5 pb-3'}>
      <label htmlFor={id} className="shrink-0 text-label font-medium text-ink-2">
        {t('editor.database')}
      </label>
      <select id={id} value={value} onChange={(event) => onChange(Number(event.target.value))} title={inline && usedOnly ? t('build.databases_used') : undefined}
        className={inline ? `${SETTINGS_SELECT} min-w-0 flex-1 max-phone:h-11` : SETTINGS_SELECT}>
        {databases.map((database) => (
          <option key={database.id} value={database.id}>
            {database.is_active ? database.name : `${database.name} (${t('projects.inactive')})`}
          </option>
        ))}
      </select>
      {usedOnly && !inline && <p className="text-label-small text-muted">{t('build.databases_used')}</p>}
    </section>
  );
}

/** The card's width and height on the board, with the sizes its type suits. */
function SizeGroup({ form, onForm }: Pick<SettingsColumnProps, 'form' | 'onForm'>) {
  return (
    <SettingsGroup title="editor.size">
      <WidthPicker value={form.width} onChange={(width) => onForm({ ...form, width })} />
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
  const source = builder.active && !builder.schema.isError ? summaryBuilder(form, databases, access) : null;
  const periodSource = props.sized && source ? { builder: source, schema: builder.schema.data, filters, values } : undefined;
  const summary = usesBuilderSummary(form.visual_config);
  const plain = summary ? null : result;
  return (
    <>
      {access !== 'looks' && !builder.active && <DatabaseGroup value={form.project_id} databases={databases} onChange={onDatabase} />}
      {(!summary || access !== 'looks') && (
        <SettingsGroup title="widgets.chart_type">
          <TypeTiles result={plain} value={form.chart_type} onChange={(type) => onForm(withType(form, type, isNew, plain))} />
          {builder.active && <SuggestionLine builder={builder} form={form} />}
        </SettingsGroup>
      )}
      <ColumnsGroup
        type={form.chart_type}
        visual={form.visual_config}
        result={result}
        builder={source}
        periodSource={periodSource}
        onVisual={(visual) => onForm(withVisual(form, visual))}
      />
      {props.clicks && !summary && (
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
      {!summary && <ReaderGroup form={form} result={result} />}
      {footer}
    </>
  );
}

export function SettingsColumn(props: SettingsColumnProps) {
  const words = useSubjectText();
  const groups = <DisplayGroups {...props} onForm={props.builder.active ? props.builder.onUserForm : props.onForm} />;
  if (props.bare) {
    return <div>{groups}</div>;
  }
  return (
    <aside aria-label={words('editor.settings')}
      className="overflow-auto border-e border-seam bg-panel max-phone:order-3 max-phone:overflow-visible max-phone:border-y max-phone:border-e-0">
      {groups}
    </aside>
  );
}

import { useId, type ReactNode } from 'react';

import type { QueryResult, WorkspaceDatabase } from '../../api/types';
import { t } from '../../i18n';
import { SuggestionLine } from './BuilderSide';
import { ClickGroup } from './ClickGroup';
import { ColumnsGroup } from './ColumnsGroup';
import { SETTINGS_SELECT, SettingsGroup } from './columnControls';
import { HEIGHT_LABEL } from './layoutInput';
import { usesBuilderSummary } from './previewInput';
import { readerPreview } from './readerPreview';
import { Segmented } from './Segmented';
import { TypeTiles } from './TypeTiles';
import type { CardDraft } from './useCardDraft';
import { summaryBuilder, withType, withVisual, type WidgetForm } from './widgetInput';
import { HEIGHTS } from './widgetList';
import { WidthPicker } from './WidthPicker';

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
    <SettingsGroup title={t('editor.reader')}>
      <p className="text-label text-ink-2">{preview.kind === 'sentence' ? preview.text : t('editor.reader_none')}</p>
      <p className="text-label-small text-muted">{t('editor.reader_hint')}</p>
    </SettingsGroup>
  );
}

interface DatabaseSelectProps {
  value: number;
  databases: readonly WorkspaceDatabase[];
  onChange: (id: number) => void;
  /** The list holds only what this person's role uses, and says so. */
  usedOnly: boolean;
}

/**
 * The database the question reads (PROJECT_PLAN 2.13), at the head of the desk's side. One that is off stays in
 * the list, marked, so a card already on it opens as it is; its preview then says why it does not run.
 */
export function DatabaseSelect({ value, databases, onChange, usedOnly }: DatabaseSelectProps) {
  const id = useId();
  return (
    <section className="flex shrink-0 flex-wrap items-center gap-x-2 border-b border-seam px-4 py-0.5 max-phone:px-3.5 max-phone:py-1">
      <label htmlFor={id} className="shrink-0 text-label font-medium text-ink-2">
        {t('editor.database')}
      </label>
      <select id={id} value={value} onChange={(event) => onChange(Number(event.target.value))}
        className={`${SETTINGS_SELECT} min-w-0 flex-1 max-phone:h-11`}>
        {databases.map((database) => (
          <option key={database.id} value={database.id}>
            {database.is_active ? database.name : `${database.name} (${t('projects.inactive')})`}
          </option>
        ))}
      </select>
      {usedOnly && <p className="w-full pb-1.5 text-label-small text-muted">{t('build.databases_used')}</p>}
    </section>
  );
}

/** The card's width and height on the board, with the sizes its type suits. */
function SizeGroup({ form, onForm }: { form: WidgetForm; onForm: (form: WidgetForm) => void }) {
  return (
    <SettingsGroup title={t('editor.size')}>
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

export interface SettingsColumnProps {
  draft: CardDraft;
  databases: readonly WorkspaceDatabase[];
  /** A card has a size on its board; a question has none. */
  sized: boolean;
  /** Offer the click switch, which the server ignores for whoever has the looks alone. */
  clicks: boolean;
  /** At the foot of the column. */
  footer?: ReactNode;
}

/** How the answer is drawn: the groups of "الأشكال والخيارات". */
export function SettingsColumn({ draft, databases, sized, clicks, footer }: SettingsColumnProps) {
  const { form, access, filters, values, builder } = draft;
  const result = draft.preview.lastGood?.result ?? null;
  const onForm = builder.active ? builder.onUserForm : draft.setForm;
  const source = builder.active && !builder.schema.isError ? summaryBuilder(form, databases, access) : null;
  const periodSource = sized && source ? { builder: source, schema: builder.schema.data, filters, values } : undefined;
  const summary = usesBuilderSummary(form.visual_config);
  const plain = summary ? null : result;
  return (
    <div>
      {(!summary || access !== 'looks') && (
        <SettingsGroup title={t('widgets.chart_type')}>
          <TypeTiles result={plain} value={form.chart_type} onChange={(type) => onForm(withType(form, type, draft.isNew, plain))} />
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
      {clicks && !summary && (
        <ClickGroup
          access={access}
          type={form.chart_type}
          visual={form.visual_config}
          onVisual={(visual_config) => onForm({ ...form, visual_config })}
          result={result}
          filters={filters}
          // Of a card on a database they do not use, the person is told only that there is a rows source.
          hasRows={access === 'looks' ? draft.savedRows : form.rows_sql.trim() !== ''}
        />
      )}
      {sized && <SizeGroup form={form} onForm={onForm} />}
      {!summary && <ReaderGroup form={form} result={result} />}
      {footer}
    </div>
  );
}

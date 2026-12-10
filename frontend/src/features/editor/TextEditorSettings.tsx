import { useId, type ReactNode } from 'react';

import type { Tab, TextCardType } from '../../api/types';
import { t } from '../../i18n';
import { HEIGHT_LABEL } from './layoutInput';
import { Segmented } from './Segmented';
import type { TextForm } from './textCardInput';
import { HEIGHTS, WIDTHS } from './widgetList';

interface TextEditorSettingsProps {
  form: TextForm;
  onForm: (form: TextForm) => void;
  /** The kind can be chosen only for a card that is not saved yet. */
  isNew: boolean;
  /** The dashboard's tabs; empty when it has none. */
  tabs: readonly Tab[];
}

/** One group of the column under a 13px ink-2 heading, with a seam below. */
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 border-b border-seam px-4 pt-2.5 pb-3 last:border-b-0">
      <h2 className="text-label font-medium text-ink-2">{title}</h2>
      {children}
    </section>
  );
}

const KINDS: readonly { kind: TextCardType; label: 'text_editor.kind_text' | 'text_editor.kind_heading' }[] = [
  { kind: 'text', label: 'text_editor.kind_text' },
  { kind: 'heading', label: 'text_editor.kind_heading' },
];

const KIND_BUTTON =
  'h-option flex-1 rounded-sm px-2.5 text-label text-muted transition-colors duration-150 ease-standard hover:text-ink aria-pressed:bg-panel-2 aria-pressed:font-medium aria-pressed:text-ink aria-pressed:shadow-[inset_0_0_0_1px_var(--color-seam-strong)]';

function KindToggle({ kind, onChange }: { kind: TextCardType; onChange: (kind: TextCardType) => void }) {
  return (
    <div role="group" aria-label={t('text_editor.kind')} className="flex gap-0.5 rounded-md border border-seam bg-bg p-0.75">
      {KINDS.map((item) => (
        <button key={item.kind} type="button" aria-pressed={kind === item.kind} onClick={() => onChange(item.kind)} className={KIND_BUTTON}>
          {t(item.label)}
        </button>
      ))}
    </div>
  );
}

function TabGroup({ form, onForm, tabs }: Pick<TextEditorSettingsProps, 'form' | 'onForm' | 'tabs'>) {
  const id = useId();
  return (
    <section className="flex flex-col gap-2 border-b border-seam px-4 pt-2.5 pb-3">
      <label htmlFor={id} className="text-label font-medium text-ink-2">
        {t('tabs.card_tab')}
      </label>
      <select
        id={id}
        value={form.tab_id ?? ''}
        onChange={(event) => onForm({ ...form, tab_id: Number(event.target.value) })}
        className="h-field w-full rounded-md border border-seam bg-bg px-2.5 text-control text-ink focus:border-accent focus:outline-none"
      >
        {tabs.map((tab) => (
          <option key={tab.id} value={tab.id}>
            {tab.name}
          </option>
        ))}
      </select>
    </section>
  );
}

const MARK = 'font-mono text-figure font-medium text-ink';

/** The marks a text may use, each beside what it makes. */
function Formats() {
  const rows: readonly { mark: ReactNode; result: ReactNode }[] = [
    { mark: <><b className={MARK}>**</b>{t('text_editor.format_sample')}<b className={MARK}>**</b></>, result: <strong className="font-semibold text-ink">{t('text_editor.format_bold')}</strong> },
    { mark: <><b className={MARK}>*</b>{t('text_editor.format_sample')}<b className={MARK}>*</b></>, result: <em>{t('text_editor.format_italic')}</em> },
    { mark: <><b className={MARK}>[</b>{t('text_editor.format_sample')}<b className={MARK}>](</b>{t('text_editor.format_sample_url')}<b className={MARK}>)</b></>, result: <span className="text-accent-text underline underline-offset-3">{t('text_editor.format_link')}</span> },
    { mark: <><b className={MARK}>-</b> {t('text_editor.format_line_start')}</>, result: t('text_editor.format_bullet') },
    { mark: <><b className={MARK}>1.</b> {t('text_editor.format_line_start')}</>, result: t('text_editor.format_number') },
    { mark: <><b className={MARK}>###</b> {t('text_editor.format_line_start')}</>, result: t('text_editor.format_heading') },
  ];
  return (
    <>
      <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3.5 gap-y-1 text-label">
        {rows.map((row, index) => (
          <div key={index} className="contents">
            <dt className="leading-[1.9] whitespace-nowrap text-muted">{row.mark}</dt>
            <dd className="m-0 leading-[1.9] text-ink-2">{row.result}</dd>
          </div>
        ))}
      </dl>
      <p className="text-label text-muted">{t('text_editor.formats_hint')}</p>
    </>
  );
}

/** The fixed column at inline-start: kind, tab, size, and the marks a text may use. */
export function TextEditorSettings({ form, onForm, isNew, tabs }: TextEditorSettingsProps) {
  const text = form.kind === 'text';
  return (
    <aside
      aria-label={t('text_editor.settings')}
      className="overflow-auto border-e border-seam bg-panel max-phone:order-3 max-phone:overflow-visible max-phone:border-y max-phone:border-e-0"
    >
      {isNew && (
        <Group title={t('text_editor.kind')}>
          <KindToggle kind={form.kind} onChange={(kind) => onForm({ ...form, kind })} />
        </Group>
      )}
      {tabs.length > 0 && <TabGroup form={form} onForm={onForm} tabs={tabs} />}
      <Group title={t('editor.size')}>
        {text ? (
          <>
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
          </>
        ) : (
          <p className="text-label text-muted">{t('text_editor.heading_size')}</p>
        )}
      </Group>
      {text && (
        <Group title={t('text_editor.formats')}>
          <Formats />
        </Group>
      )}
    </aside>
  );
}

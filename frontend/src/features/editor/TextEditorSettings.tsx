import type { ReactNode } from 'react';

import type { Tab, TextCardType } from '../../api/types';
import { t } from '../../i18n';
import { DESK_SIDE } from '../builder/DeskFrame';
import { SETTINGS_SELECT, SettingsGroup } from './columnControls';
import { ChoiceSegmented } from './fieldControls';
import { HEIGHT_LABEL } from './layoutInput';
import { Segmented } from './Segmented';
import type { TextForm } from './textCardInput';
import { HEIGHTS } from './widgetList';
import { WidthPicker } from './WidthPicker';

interface TextEditorSettingsProps {
  form: TextForm;
  onForm: (form: TextForm) => void;
  /** The kind can be chosen only for a card that is not saved yet. */
  isNew: boolean;
  /** The dashboard's tabs; empty when it has none. */
  tabs: readonly Tab[];
}

const KINDS: readonly { value: TextCardType; label: 'text_editor.kind_text' | 'text_editor.kind_heading' }[] = [
  { value: 'text', label: 'text_editor.kind_text' },
  { value: 'heading', label: 'text_editor.kind_heading' },
];

function TabGroup({ form, onForm, tabs }: Pick<TextEditorSettingsProps, 'form' | 'onForm' | 'tabs'>) {
  return (
    <SettingsGroup title={t('tabs.card_tab')}>
      <select
        aria-label={t('tabs.card_tab')}
        value={form.tab_id ?? ''}
        onChange={(event) => onForm({ ...form, tab_id: Number(event.target.value) })}
        className={SETTINGS_SELECT}
      >
        {tabs.map((tab) => (
          <option key={tab.id} value={tab.id}>
            {tab.name}
          </option>
        ))}
      </select>
    </SettingsGroup>
  );
}

const MARK = 'font-mono text-code font-medium text-ink';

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

/** Beside the text: its kind, its tab, its size, and the marks it may use. On phones under the card it changes. */
export function TextEditorSettings({ form, onForm, isNew, tabs }: TextEditorSettingsProps) {
  const text = form.kind === 'text';
  return (
    <aside aria-label={t('text_editor.settings')} className={`${DESK_SIDE} overflow-auto pt-1.5 max-phone:order-last max-phone:overflow-visible max-phone:border-t max-phone:border-seam`}>
      {isNew && (
        <SettingsGroup title={t('text_editor.kind')}>
          <ChoiceSegmented label={t('text_editor.kind')} value={form.kind} options={KINDS} onChange={(kind) => onForm({ ...form, kind })} />
        </SettingsGroup>
      )}
      {tabs.length > 0 && <TabGroup form={form} onForm={onForm} tabs={tabs} />}
      <SettingsGroup title={t('editor.size')}>
        {text ? (
          <>
            <WidthPicker value={form.width} onChange={(width) => onForm({ ...form, width })} />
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
      </SettingsGroup>
      {text && (
        <SettingsGroup title={t('text_editor.formats')}>
          <Formats />
        </SettingsGroup>
      )}
    </aside>
  );
}

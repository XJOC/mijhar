import { useId, useLayoutEffect, useRef } from 'react';

import { Icon, type IconName } from '../../components/icons';
import { hasUnsafeLink } from '../dashboards/textFormat';
import { NUMBER_LOCALE, t, type MessageKey } from '../../i18n';
import { applyFormat, type FormatAction } from './formatActions';
import { limitOf, normalizeHeading, usedLength, type TextForm } from './textCardInput';

const TOOLS: readonly { action: FormatAction; glyph: IconName; label: MessageKey; gapBefore?: boolean }[] = [
  { action: 'heading', glyph: 'inlineHeading', label: 'text_editor.tool_heading' },
  { action: 'bold', glyph: 'bold', label: 'text_editor.tool_bold', gapBefore: true },
  { action: 'italic', glyph: 'italic', label: 'text_editor.tool_italic' },
  { action: 'link', glyph: 'link', label: 'text_editor.tool_link' },
  { action: 'bullets', glyph: 'bulletList', label: 'text_editor.tool_bullets', gapBefore: true },
  { action: 'numbers', glyph: 'numberList', label: 'text_editor.tool_numbers' },
];

const FIELD =
  'w-full rounded-md border border-seam bg-bg px-3.5 text-ink transition-colors duration-150 ease-standard placeholder:text-muted focus:border-accent focus:outline-none';

interface WriterProps {
  form: TextForm;
  onForm: (form: TextForm) => void;
}

/** "199 / 5,000", in mono, in coral past the limit. */
function Count({ form }: { form: TextForm }) {
  const used = usedLength(form);
  const limit = limitOf(form.kind);
  return (
    <span dir="ltr" className={`font-mono text-mono-small whitespace-nowrap ${used > limit ? 'text-down' : 'text-muted'}`}>
      {used.toLocaleString(NUMBER_LOCALE)} / {limit.toLocaleString(NUMBER_LOCALE)}
    </span>
  );
}

/** The line under the field: what is stored, or the rule a link in it breaks. */
function Foot({ form }: { form: TextForm }) {
  const badLink = form.kind === 'text' && hasUnsafeLink(form.text);
  let note = form.kind === 'text' ? t('text_editor.foot_text') : t('text_editor.foot_heading');
  if (badLink) {
    note = t('text_editor.foot_link');
  }
  return (
    <div className={`flex justify-between gap-3 text-label ${badLink ? 'text-down' : 'text-muted'}`}>
      <span>{note}</span>
      <Count form={form} />
    </div>
  );
}

/** The text field and the toolbar that marks what is selected in it. */
function TextArea({ form, onForm, labelId }: WriterProps & { labelId: string }) {
  const area = useRef<HTMLTextAreaElement>(null);
  // The new selection waits for the render that carries the new text.
  const selection = useRef<{ start: number; end: number } | null>(null);

  useLayoutEffect(() => {
    const next = selection.current;
    if (next !== null && area.current !== null) {
      selection.current = null;
      area.current.focus();
      area.current.setSelectionRange(next.start, next.end);
    }
  });

  function format(action: FormatAction) {
    const element = area.current;
    if (element === null) {
      return;
    }
    const edit = applyFormat(form.text, element.selectionStart, element.selectionEnd, action);
    selection.current = { start: edit.start, end: edit.end };
    onForm({ ...form, text: edit.value });
  }

  return (
    <>
      <div role="toolbar" aria-label={t('text_editor.toolbar')} className="flex gap-0.5 self-start rounded-md border border-seam bg-bg p-0.5">
        {TOOLS.map((tool) => (
          <span key={tool.action} className="flex gap-0.5">
            {tool.gapBefore === true && <span aria-hidden="true" className="mx-0.5 my-1 w-px bg-seam" />}
            <button
              type="button"
              aria-label={t(tool.label)}
              title={t(tool.label)}
              onClick={() => format(tool.action)}
              className="grid size-option place-items-center rounded-sm text-ink-2 transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink"
            >
              <Icon name={tool.glyph} />
            </button>
          </span>
        ))}
      </div>
      <textarea
        ref={area}
        aria-labelledby={labelId}
        dir="auto"
        value={form.text}
        placeholder={t('text_editor.text_placeholder')}
        onChange={(event) => onForm({ ...form, text: event.target.value })}
        // It starts at 232px and grows with its text up to 520px, then scrolls; no resize grip.
        className={`${FIELD} field-sizing-content max-h-130 min-h-58 resize-none overflow-y-auto py-2.5 text-body leading-[1.7] max-phone:min-h-50`}
      />
    </>
  );
}

/** The writing area: a text with its toolbar, or a heading in a single line. */
export function TextEditorWriter({ form, onForm }: WriterProps) {
  const labelId = useId();
  const text = form.kind === 'text';
  return (
    <section className="flex flex-col gap-2 border-b border-seam px-6 pt-3 pb-3.5 max-sheet:px-4.5 max-phone:order-1 max-phone:px-3.5">
      <h2 id={labelId} className="text-label font-medium text-ink-2">
        {text ? t('text_editor.text_label') : t('text_editor.heading_label')}
      </h2>
      {text ? (
        <TextArea form={form} onForm={onForm} labelId={labelId} />
      ) : (
        <input
          aria-labelledby={labelId}
          dir="auto"
          value={form.heading}
          placeholder={t('text_editor.heading_placeholder')}
          onChange={(event) => onForm({ ...form, heading: normalizeHeading(event.target.value) })}
          className={`${FIELD} h-12 text-title font-semibold`}
        />
      )}
      <Foot form={form} />
    </section>
  );
}

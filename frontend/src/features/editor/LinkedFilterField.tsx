import { useEffect, useId, useRef } from 'react';

import { inputClass } from '../../components/form';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import type { FilterDraft } from './filterInput';
import { filterLabel, type LinkEditor } from './linkedFilters';

type Pair = NonNullable<LinkEditor['pair']>;

function withLabels(text: string, pair: Pair) {
  return text.split(/(\{parent\}|\{child\})/).map((part) => {
    if (part === '{parent}') return <bdi key={part}>{filterLabel(pair.parent)}</bdi>;
    if (part === '{child}') return <bdi key={part}>{filterLabel(pair.child)}</bdi>;
    return part;
  });
}

function note(link: LinkEditor) {
  if (link.blocked) return t('filterEditor.pinned');
  if (link.member && !link.pair) return t('filterEditor.invalid');
  if (link.focus === 'unlink' && link.pair) return withLabels(t('filterEditor.unlinkFirst'), link.pair);
  if (link.pair) return withLabels(t('filterEditor.order'), link.pair);
  if (link.taken) return t('filterEditor.taken');
  return link.choices.length ? t('filterEditor.hint') : t('filterEditor.needsParent');
}

interface FieldProps {
  link: LinkEditor;
  draft: FilterDraft;
  onChange: (draft: FilterDraft) => void;
}

export function LinkedFilterField({ link, draft, onChange }: FieldProps) {
  const id = useId();
  const field = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (link.focus) field.current?.focus();
  }, [link.focus]);
  const linked = draft.dependsOn !== undefined;
  if (draft.kept) return null;
  if (!linked && link.member) {
    return link.pair ? null : <p role="alert" className="text-control text-down">{note(link)}</p>;
  }
  if (!linked && (draft.source !== 'query' || draft.kind !== 'text' || draft.multiple)) return null;
  const invalid = linked && !link.pair;
  const alert = invalid || link.focus === 'unlink';
  // A trimmed name cannot be a space. Keep the blank choice free for unlinking.
  const current = invalid ? ' ' : draft.dependsOn ?? '';
  const hint = `${id}-hint`;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-control font-medium text-ink">{t('filterEditor.label')}</label>
      <select
        id={id}
        ref={field}
        aria-invalid={invalid}
        aria-describedby={hint}
        disabled={link.blocked || (!linked && !link.choices.length)}
        className={`${inputClass} min-h-11 min-w-0`}
        value={current}
        onChange={(event) => onChange({ ...draft, dependsOn: event.target.value || undefined })}
      >
        <option value="">{t('filterEditor.none')}</option>
        {invalid && <option value={current} disabled>{t('filterEditor.unavailable')}</option>}
        {link.choices.map(({ name, label }) => <option key={name} value={name}>{label}</option>)}
      </select>
      <p id={hint} role={alert ? 'alert' : 'status'} className={`text-control wrap-anywhere ${alert ? 'text-down' : 'text-ink-2'}`}>
        {note(link)}
      </p>
    </div>
  );
}

const CHIP = 'flex min-h-10 max-w-full flex-wrap items-center gap-x-1.5 rounded-md border border-seam bg-panel px-2.75 py-1 text-control wrap-anywhere';

export function LinkedFilterPreview({ pair }: { pair: Pair }) {
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <h4 className="text-title font-semibold">{t('filterEditor.preview')}</h4>
      <div role="status" className="flex flex-wrap gap-2">
        <span className={CHIP}>
          <bdi className="text-muted">{filterLabel(pair.parent)}</bdi>
          <span>{t('filters.all')}</span>
          <Icon name="chevronDown" size={16} className="text-muted" />
        </span>
        <span className={CHIP}>
          <bdi className="text-muted">{filterLabel(pair.child)}</bdi>
          <span>{withLabels(t('filterEditor.choose'), pair)}</span>
          <Icon name="lock" size={16} className="text-muted" />
        </span>
      </div>
      <p className="text-control text-ink-2">{t('filterEditor.hint')}</p>
      <p className="text-label text-muted">{t('filterEditor.checkOnSave')}</p>
    </section>
  );
}

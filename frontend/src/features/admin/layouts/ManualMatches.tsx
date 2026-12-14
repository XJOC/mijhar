import { useState } from 'react';

import { Button } from '../../../components/Button';
import { Dialog } from '../../../components/Dialog';
import { inputClass } from '../../../components/form';
import { t, type MessageKey } from '../../../i18n';
import { number, previewMatches, type Label, type Manual, type Review, type Source } from './layouts';
import { choices, matchError, validMatches } from './manual';

const kindName = { question: 'querylog.tag.question', heading: 'widgets.type_heading', text: 'widgets.type_text' } as const;

// Bound the number of selects. Each one can contain every free target in a large tab.
const PAGE = 8;

function position(row: number, col: number) {
  return `${t('layouts.row')} ${number(row)} · ${t('layouts.column')} ${number(col)}`;
}

function targetName(target: Manual['targets'][number], label: Label | undefined) {
  const place = label && label.row !== null && label.col !== null ? position(label.row, label.col) : t('layouts.auto');
  return `${target.name || t('layouts.unnamed')} · ${place} · #${number(target.id)}`;
}

interface RowProps {
  source: Source;
  tab: string | undefined;
  targets: Manual['targets'];
  labels: Map<number, Label>;
  selected: number | null;
  used: ReadonlySet<number>;
  onChange: (id: number | null) => void;
}

function MatchRow({ source, tab, targets, labels, selected, used, onChange }: RowProps) {
  const available = choices(targets, source, selected, used);
  return (
    <li className="py-3">
      <label className="flex min-w-0 flex-col gap-1.5">
        <span className="wrap-anywhere text-label text-muted">
          {tab && <><bdi>{tab}</bdi> · </>}{t(kindName[source.kind])} · {position(source.row + 1, source.col + 1)}
          {' · '}<bdi dir="ltr">{number(source.size_x)} × {number(source.size_y)}</bdi>
        </span>
        <bdi className="wrap-anywhere text-control font-medium">{source.name || t('layouts.unnamed')}</bdi>
        <span className="sr-only">{t('layouts.match_target')}</span>
        <select
          className={inputClass}
          disabled={!available.length}
          value={selected ?? ''}
          onChange={(event) => onChange(event.target.value === '' ? null : Number(event.target.value))}
        >
          <option value="">{t('layouts.match_skip')}</option>
          {available.map((card) => (
            <option key={card.id} value={card.id}>{targetName(card, labels.get(card.id))}</option>
          ))}
        </select>
      </label>
      {!available.length && <p className="mt-1 text-label text-muted">{t('layouts.match_empty')}</p>}
    </li>
  );
}

interface Props {
  item: Review;
  manual: Manual;
  onCancel: () => void;
  onReview: (updated: Review, matches: Manual['matches']) => void;
}

function Rows({ item, manual, matches, onChange }: Pick<Props, 'item' | 'manual'> & {
  matches: Manual['matches'];
  onChange: (index: number, id: number | null) => void;
}) {
  const [start, setStart] = useState(0);
  const names = new Map(item.tab_names);
  const labels = new Map(item.labels.map((label) => [label.id, label]));
  const used = new Set(matches.filter((id) => id !== null));
  const total = manual.sources.length;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 text-label">
        <span role="status" className="text-accent-text">
          {t('layouts.match_count').replace('{count}', number(used.size)).replace('{total}', number(total))}
        </span>
        {total > PAGE && (
          <div className="flex items-center gap-2">
            <Button disabled={!start} onClick={() => setStart(start - PAGE)}>{t('explorer.previous')}</Button>
            <bdi dir="ltr">{number(start + 1)}–{number(Math.min(total, start + PAGE))}</bdi>
            <Button disabled={start + PAGE >= total} onClick={() => setStart(start + PAGE)}>{t('explorer.next')}</Button>
          </div>
        )}
      </div>
      <ul className="mt-2 divide-y divide-seam border-t border-seam">
        {manual.sources.slice(start, start + PAGE).map((source, index) => (
          <MatchRow
            key={start + index} source={source} tab={source.tab_id === null ? undefined : names.get(source.tab_id)}
            targets={manual.targets} labels={labels} selected={matches[start + index] ?? null} used={used}
            onChange={(id) => onChange(start + index, id)}
          />
        ))}
      </ul>
    </>
  );
}

export function ManualMatches({ item, manual, onCancel, onReview }: Props) {
  const [matches, setMatches] = useState(manual.matches);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<MessageKey>();
  const allowed = !pending && error !== 'layouts.conflict' && validMatches(manual, matches);

  async function submit() {
    if (!allowed) return;
    setPending(true);
    setError(undefined);
    try {
      const result = await previewMatches(item.id, manual, matches);
      if (result && result.id === item.id) onReview(result, matches);
      else setError('layouts.file_request');
    } catch (cause) {
      setError(matchError(cause));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      title={t('layouts.manual')} busy={pending} onClose={onCancel} onSubmit={() => void submit()}
      actions={<>
        <Button disabled={pending} onClick={onCancel}>{t('action.cancel')}</Button>
        <Button type="submit" variant="primary" disabled={!allowed}>
          {t(pending ? 'layouts.match_previewing' : 'layouts.match_preview')}
        </Button>
      </>}
    >
      <p className="wrap-anywhere text-control font-medium"><bdi>{item.title}</bdi></p>
      <p className="text-label text-pretty text-muted">{t('layouts.match_hint')}</p>
      {error && <p role="alert" className="text-control text-down">{t(error)}</p>}
      <fieldset disabled={pending || error === 'layouts.conflict'} className="min-w-0" aria-busy={pending}>
        <Rows item={item} manual={manual} matches={matches} onChange={(index, id) => {
          setError(undefined);
          setMatches(matches.map((value, at) => at === index ? id : value));
        }} />
      </fieldset>
    </Dialog>
  );
}

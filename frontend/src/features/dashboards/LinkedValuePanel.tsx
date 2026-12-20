import { useLayoutEffect } from 'react';

import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { fill } from './drill';
import type { Level } from './linkedFilters';
import type { LinkedFilters } from './useLinkedFilters';
import { SEARCH_FROM } from './useListState';
import { ValueListContent } from './ValueListContent';
import { LoadingRows } from './ValueNotes';
import { ValuePanelShell } from './ValuePanelShell';

type Props = {
  id: string;
  level: Level;
  linked: LinkedFilters;
  onPick: (values: string[]) => void;
  onClose: () => void;
  onParent: () => void;
};

function Choices({ level, linked, onParent, onPick, onClose }: Props) {
  const { evidence, time } = linked[level];
  const { parent, child } = linked.pair;
  const name = linked.pair[level].label;
  const selected = linked.selection[level];
  if (evidence.kind === 'checking') return <LoadingRows multiple={false} />;
  if (evidence.kind !== 'list') {
    return (
      <div className="flex flex-col items-start gap-3 overflow-auto p-3 text-control wrap-anywhere">
        <p role="alert">{evidence.kind === 'cut' ? t('filterView.cut') : fill(t('filterView.failed'), { name })}</p>
        <Button className="min-h-11" onClick={() => linked.retry(level)}>{t('action.retry')}</Button>
        {level === 'child' && linked.status.level === level && (
          <Button className="min-h-11 h-auto! whitespace-normal! wrap-anywhere py-2" onClick={() => onPick([])}>
            {fill(t('filterView.skip'), { child: child.label })}
          </Button>
        )}
      </div>
    );
  }
  if (!evidence.list.options.length) {
    return (
      <div className="flex flex-col items-start gap-3 overflow-auto p-3 text-control wrap-anywhere">
        <p role="status">{level === 'child' ? fill(t('filterView.empty'), { parent: parent.label }) : fill(t('valuelist.empty'), { name })}</p>
        {level === 'child' && (
          <Button className="min-h-11 h-auto! whitespace-normal! wrap-anywhere py-2" onClick={onParent}>{fill(t('filterView.change'), { parent: parent.label })}</Button>
        )}
      </div>
    );
  }
  return (
    <ValueListContent
      linked
      name={name}
      list={evidence.list}
      multiple={false}
      applied={selected ? [selected.value] : []}
      fetchedAt={time}
      onApply={onPick}
      onClose={onClose}
    />
  );
}

export default function LinkedValuePanel(props: Props) {
  const { id, level, linked, onClose } = props;
  const { evidence } = linked[level];
  const short = evidence.kind !== 'list' || evidence.list.options.length < SEARCH_FROM;
  const parent = level === 'child' ? linked.selection.parent?.label : undefined;
  const name = linked.pair[level].label;
  useLayoutEffect(() => {
    const panel = document.getElementById(id);
    if (!panel) return;
    if (getComputedStyle(panel).position === 'fixed') panel.setAttribute('aria-modal', 'true');
    // During loading there is no listbox yet. Keep Escape and Tab in reach.
    panel.tabIndex = -1;
    panel.focus({ preventScroll: true });
  }, [id, evidence.kind]);
  return (
    <ValuePanelShell id={id} label={name} shape={short ? 'short' : 'single'} onClose={onClose}>
      {parent && (
        <p className="max-h-24 shrink-0 overflow-auto border-b border-seam px-3 py-2.5 text-control text-ink-2 wrap-anywhere">
          {linked.pair.parent.label} · <bdi className="font-semibold">{parent}</bdi>
        </p>
      )}
      <Choices {...props} />
    </ValuePanelShell>
  );
}

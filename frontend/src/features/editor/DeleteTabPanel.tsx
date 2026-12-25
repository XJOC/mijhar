import { useEffect, useRef, useState } from 'react';

import type { Tab } from '../../api/types';
import { Button } from '../../components/Button';
import { plural, t } from '../../i18n';
import { LockLine } from '../dashboards/Lock';
import { OpenPanel } from './OpenPanel';
import { tabErrorMessage } from './tabInput';

interface DeleteTabPanelProps {
  tab: Tab;
  /** The tabs it could send its cards to: every other tab. */
  others: readonly Tab[];
  cardCount: number;
  /** One of its cards is locked against this builder, so the cards can only move. */
  dropLocked: boolean;
  pending: boolean;
  error: unknown;
  /** The tab the cards move to, or null to delete them with the tab. */
  onConfirm: (moveTo: number | null) => void;
  onCancel: () => void;
}

/** Asks what becomes of a tab's cards before the tab goes: moved to another tab (the default) or deleted with it. */
export function DeleteTabPanel({ tab, others, cardCount, dropLocked, pending, error, onConfirm, onCancel }: DeleteTabPanelProps) {
  const [moves, setMoves] = useState(true);
  const [target, setTarget] = useState(others[0]?.id ?? null);
  const lastOther = others.length === 1 ? others[0] : undefined;
  const panel = useRef<HTMLDivElement>(null);
  // The menu that asked for it is gone, and the focus with it.
  useEffect(() => panel.current?.focus(), []);

  return (
    <OpenPanel ref={panel} tabIndex={-1} role="alertdialog" aria-label={t('tabs.delete_title').replace('{name}', tab.name)}>
      <h3 className="text-title font-semibold">{t('tabs.delete_title').replace('{name}', tab.name)}</h3>
      {cardCount === 0 ? (
        <p className="mt-1 text-control text-ink-2">{t('tabs.delete_empty')}</p>
      ) : (
        <>
          <p className="mt-1 text-control text-ink-2">
            {plural('tabs.cards', cardCount, String(cardCount))}. {t('tabs.delete_choice')}
          </p>
          <div className="mt-2.5 flex flex-col gap-1.5">
            <label className="flex min-h-field flex-wrap items-center gap-2.5 text-control">
              <input type="radio" name="fate" checked={moves} onChange={() => setMoves(true)} className="size-4 accent-accent" />
              {t('tabs.delete_move')}
              <select
                value={target ?? ''}
                aria-label={t('tabs.delete_move_to')}
                onFocus={() => setMoves(true)}
                onChange={(event) => setTarget(Number(event.target.value))}
                className="h-field rounded-md border border-seam-strong bg-panel px-2.5 text-control text-ink focus:border-accent focus:outline-none"
              >
                {others.map((other) => (
                  <option key={other.id} value={other.id}>
                    {other.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={`flex min-h-field items-center gap-2.5 text-control ${dropLocked ? 'text-muted' : ''}`}>
              <input type="radio" name="fate" checked={!moves} disabled={dropLocked} onChange={() => setMoves(false)} className="size-4 accent-accent" />
              {t('tabs.delete_drop')}
            </label>
          </div>
          {dropLocked && <LockLine className="mt-2">{t('lock.tab_alert')}</LockLine>}
          {moves && <p className="mt-1.5 text-label text-muted">{t('tabs.delete_move_hint')}</p>}
        </>
      )}
      {lastOther !== undefined && <p className="mt-2.5 text-label text-warn">{t('tabs.delete_last').replace('{name}', lastOther.name)}</p>}
      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        <Button variant="danger" disabled={pending} onClick={() => onConfirm(cardCount > 0 && moves ? target : null)}>
          {t('tabs.delete')}
        </Button>
        <Button disabled={pending} onClick={onCancel}>
          {t('action.cancel')}
        </Button>
        {error !== null && error !== undefined && (
          <span role="alert" className="text-control text-down">
            {tabErrorMessage(error, 'target')}
          </span>
        )}
      </div>
    </OpenPanel>
  );
}


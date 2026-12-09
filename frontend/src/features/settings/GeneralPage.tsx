import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { apiSend } from '../../api/client';
import type { OutlineCard, Settings } from '../../api/navigation';
import type { Layout } from '../../api/types';
import { Button } from '../../components/Button';
import { ErrorState } from '../../components/ErrorState';
import { RequestError } from '../../components/form';
import { SkeletonBar } from '../../components/Skeleton';
import { t, type MessageKey } from '../../i18n';
import { Mini } from '../browse/Mini';
import { SETTINGS_KEY, useSettings } from '../dashboards/useBoardLayout';

const SAMPLE: OutlineCard[] = [
  [1, 1, 'kpi'],
  [1, 1, 'kpi'],
  [2, 1, 'progress'],
  [3, 2, 'line'],
  [1, 2, 'pie'],
];

const SHAPES: readonly { value: Layout; label: MessageKey; hint: MessageKey }[] = [
  { value: 'seamed', label: 'layout.seamed', hint: 'general.seamed_hint' },
  { value: 'spaced', label: 'layout.spaced', hint: 'general.spaced_hint' },
];

function ShapeChoice({ shape, checked, onChoose }: { shape: (typeof SHAPES)[number]; checked: boolean; onChoose: () => void }) {
  return (
    <label
      className={`flex cursor-pointer flex-col gap-2.5 rounded-md border bg-panel p-3 transition-colors duration-150 ease-standard has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent ${checked ? 'border-accent shadow-[inset_0_0_0_1px_var(--color-accent)]' : 'border-seam hover:border-seam-strong'}`}
    >
      <input type="radio" name="board-layout" checked={checked} onChange={onChoose} className="sr-only" />
      <Mini outline={SAMPLE} layout={shape.value} />
      <span className="font-medium text-ink">{t(shape.label)}</span>
      <small className="text-label text-muted">{t(shape.hint)}</small>
    </label>
  );
}

function Shape({ saved }: { saved: Layout }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Layout | null>(null);
  const [done, setDone] = useState(false);
  const chosen = draft ?? saved;
  const dirty = chosen !== saved;
  const save = useMutation({
    mutationFn: (layout: Layout) => apiSend<Settings>('PUT', '/admin/settings', { board_layout: layout }),
    onSuccess: (reply, layout) => {
      queryClient.setQueryData<Settings>(SETTINGS_KEY, reply ?? { board_layout: layout });
      setDraft(null);
      setDone(true);
    },
  });
  return (
    <section aria-labelledby="shape-title" className="border-t border-seam pt-4.5">
      <h2 id="shape-title" className="text-title font-semibold">
        {t('general.cards_shape')}
      </h2>
      <p className="mt-0.5 max-w-prose text-control text-muted text-pretty">{t('general.cards_hint')}</p>
      <div role="radiogroup" aria-labelledby="shape-title" className="mt-3.5 grid max-w-110 grid-cols-2 gap-3 max-phone:grid-cols-1">
        {SHAPES.map((shape) => (
          <ShapeChoice
            key={shape.value}
            shape={shape}
            checked={chosen === shape.value}
            onChoose={() => {
              setDraft(shape.value);
              setDone(false);
            }}
          />
        ))}
      </div>
      <div className="mt-3.5 flex flex-wrap items-center gap-3">
        <Button variant={dirty ? 'primary' : 'secondary'} disabled={!dirty || save.isPending} onClick={() => save.mutate(chosen)}>
          {save.isPending ? t('form.saving') : t('action.save')}
        </Button>
        <span role="status" className="text-label text-muted">
          {dirty ? t('general.unsaved') : done ? t('general.saved') : ''}
        </span>
        <RequestError error={save.error} />
      </div>
    </section>
  );
}

/** Settings › عام: the choices that belong to the whole organization. */
export function GeneralPage() {
  const settings = useSettings();
  return (
    <div className="flex max-w-5xl flex-col gap-4.5">
      <h1 className="text-headline font-semibold">{t('settings.general')}</h1>
      {settings.isPending && (
        <div role="status" aria-label={t('state.loading')} aria-busy="true" className="flex flex-col gap-3">
          <SkeletonBar className="w-1/4" />
          <SkeletonBar className="h-24 w-72" />
        </div>
      )}
      {settings.isError && <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />}
      {settings.isSuccess && <Shape saved={settings.data.board_layout} />}
    </div>
  );
}

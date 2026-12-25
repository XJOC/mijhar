import { useRef } from 'react';

import type { DashboardView } from '../../api/types';
import { Button } from '../../components/Button';
import { Form } from '../../components/form';
import { t } from '../../i18n';
import { FilterList } from './FilterList';
import { FilterWorkbench } from './FilterWorkbench';
import type { FilterDraft } from './filterInput';
import { OpenPanel } from './OpenPanel';
import { useFilterDrafts } from './useFilterDrafts';

/** The preview button leads while the values were never previewed, the SQL moved on, or the last preview failed. */
export function previewLeads(draft: FilterDraft | undefined, ranSql: string | null, failed: boolean): boolean {
  return draft?.source === 'query' && draft.kept === undefined && (ranSql === null || ranSql !== draft.querySql || failed);
}

type Work = ReturnType<typeof useFilterDrafts>;

/**
 * The open filter's settings and the save of them all, with one PUT. It stays while anything is unsaved, also with
 * every filter closed. Exactly one button is primary: the preview while it leads, else save.
 */
export function FilterPanel({ work }: { work: Work }) {
  const { drafts, selected, preview, update, writesSql, link } = work;
  const current = drafts[selected];
  const previewPrimary = !link.member && !work.unlinked && previewLeads(current, preview.ranSql, preview.error !== null);
  const actions = (
    <>
      <Button onClick={work.cancel} disabled={update.isPending}>
        {t('action.cancel')}
      </Button>
      {!update.isPending && work.dirty && <span className="text-label text-muted">{t('editor.note_dirty')}</span>}
      {current !== undefined && current.kept === undefined && (
        <Button variant="danger" onClick={() => work.remove(selected)} disabled={update.isPending} className="order-1 phone:ms-auto">
          {t('filters.remove')}
        </Button>
      )}
    </>
  );
  return (
    <OpenPanel>
      <Form onSubmit={work.submit} submitLabel={t('filters.save')} pending={update.isPending} error={update.error} actions={actions} primary={!previewPrimary && work.dirty}>
        {current !== undefined && (
          <div inert={update.isPending}>
            <FilterWorkbench
              link={link}
              drafts={drafts}
              selected={selected}
              current={current}
              errors={work.errors}
              defaultProjectId={work.defaultProjectId}
              preview={preview}
              previewPrimary={previewPrimary}
              queryLocked={!writesSql}
              onChange={(next) => work.change(drafts.map((item, at) => (at === selected ? next : item)))}
            />
          </div>
        )}
        {link.problem !== undefined && !link.member && (
          <p role="alert" className="text-control text-down">
            {t(link.blocked ? 'filterEditor.pinned' : 'filterEditor.invalid')}
          </p>
        )}
      </Form>
    </OpenPanel>
  );
}

/** The dashboard's filters, in a line over its cards as a reader has them; the one pressed opens its settings under it. */
export function FiltersSection({ dashboard, admin }: { dashboard: DashboardView; admin: boolean }) {
  const section = useRef<HTMLElement>(null);
  const work = useFilterDrafts(dashboard, admin, () => section.current?.focus());
  const { drafts, selected } = work;
  return (
    <section ref={section} tabIndex={-1} aria-label={t('filters.title')} className="flex flex-col gap-3 outline-none">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
        <h2 className="text-title font-semibold">{t('filters.title')}</h2>
        <FilterList drafts={drafts} selected={selected} onSelect={work.select} onAdd={work.add} />
        <span role="status" className="text-label text-up empty:absolute">
          {work.saved ? t('filters.saved') : ''}
        </span>
      </div>
      {(drafts[selected] !== undefined || work.dirty) && <FilterPanel work={work} />}
    </section>
  );
}

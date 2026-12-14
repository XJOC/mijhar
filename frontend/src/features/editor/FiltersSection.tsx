import { Button } from '../../components/Button';
import { Form } from '../../components/form';
import { t } from '../../i18n';
import { AdminSection } from '../admin/AdminPage';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { FilterWorkbench } from './FilterWorkbench';
import type { DashboardView } from '../../api/types';
import type { FilterDraft } from './filterInput';
import { useFilterDrafts } from './useFilterDrafts';

/** The preview button leads while the values were never previewed, the SQL moved on, or the last preview failed. */
export function previewLeads(draft: FilterDraft | undefined, ranSql: string | null, failed: boolean): boolean {
  return draft?.source === 'query' && draft.kept === undefined && (ranSql === null || ranSql !== draft.querySql || failed);
}

/**
 * The dashboard's filters as a workbench: the list, the selected filter's
 * form, and the values preview, saved with one PUT (DESIGN.md, Filter values
 * source). Exactly one button is primary: the preview while it leads, else save.
 */
export function FiltersSection({ dashboard, admin }: { dashboard: DashboardView; admin: boolean }) {
  const work = useFilterDrafts(dashboard, admin);
  // A values query is SQL on a database, so it takes using one.
  const usesDatabase = useWorkspaceTree().data?.databases.some((db) => !db.builder_only) === true;
  const writesSql = admin || usesDatabase;
  const { drafts, selected, preview, update } = work;
  const current = drafts[selected];
  const previewPrimary = previewLeads(current, preview.ranSql, preview.error !== null);
  const note = update.isPending || work.saved || !work.dirty ? null : t('editor.note_dirty');
  const actions = (
    <>
      <Button onClick={work.cancel} disabled={!work.dirty}>
        {t('action.cancel')}
      </Button>
      {note !== null && <span className="text-label text-muted">{note}</span>}
    </>
  );
  return (
    <AdminSection title={t('filters.title')}>
      {/* Without a database to write SQL on, a filter is tied to a card through its question. */}
      <p className="text-control text-muted">{t(writesSql ? 'filters.intro' : 'build.filters_intro')}</p>
      <Form
        onSubmit={work.submit}
        submitLabel={t('filters.save')}
        pending={update.isPending}
        error={update.error}
        actions={actions}
        primary={!previewPrimary && work.dirty}
      >
        <FilterWorkbench
          drafts={drafts}
          selected={selected}
          current={current}
          errors={work.errors}
          defaultProjectId={work.defaultProjectId}
          preview={preview}
          previewPrimary={previewPrimary}
          queryLocked={!writesSql}
          onSelect={work.select}
          onAdd={work.add}
          onChange={(next) => work.change(drafts.map((item, at) => (at === selected ? next : item)))}
          onRemove={() => work.remove(selected)}
        />
      </Form>
      {work.saved && (
        <p role="status" className="text-control text-up">
          {t('filters.saved')}
        </p>
      )}
    </AdminSection>
  );
}

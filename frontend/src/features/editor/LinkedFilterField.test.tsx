import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { DashboardView } from '../../api/types';
import { t } from '../../i18n';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { EMPTY_FILTER, toFilters, type FilterDraft } from './filterInput';
import { FilterList } from './FilterList';
import { FilterPanel } from './FiltersSection';
import { FilterWorkbench } from './FilterWorkbench';
import { linkEditor, type LinkEditor } from './linkedFilters';
import { LinkedFilterField } from './LinkedFilterField';
import { LinkedFilterQuery } from './LinkedFilterQuery';
import { NONE, useFilterDrafts } from './useFilterDrafts';
import type { Preview } from './usePreview';

function query(name: string, label: string): FilterDraft {
  return {
    ...EMPTY_FILTER, name, label, source: 'query', queryProjectId: 3,
    querySql: `SELECT DISTINCT ${name} FROM branches WHERE ${name} IS NOT NULL ORDER BY ${name}`,
  };
}

const parent = query('region', 'Region');
const city = query('city', 'City');
const child = { ...city, dependsOn: 'region' };
const access = { databases: [{ id: 3, kind: 'mysql' as const, name: 'Demo', is_active: true }], blocked: false };
const dashboard: DashboardView = {
  id: 42, title: 'Demo', description: '', folder_id: 3, filters: toFilters([parent, child]), widgets: [], tabs: [],
  can_build: true, lock: null, delete_lock: null, filters_locked: false,
};
const idle = () => undefined;
const preview: Preview = {
  run: idle, runAsync: async () => true, runSaved: idle, reset: idle, pending: false, error: null,
  result: null, files: null, lastGood: null, ranSql: null,
};

function render(drafts: FilterDraft[], link?: LinkEditor) {
  const [current] = drafts;
  if (!current) throw new Error('Missing filter');
  return renderToStaticMarkup(
    <FilterWorkbench
      drafts={drafts} selected={0} current={current} defaultProjectId={3} link={link}
      errors={{ name: undefined, source: undefined, range: undefined }}
      preview={preview} previewPrimary={false} queryLocked={false} onChange={idle}
    />,
  );
}

/** The dashboard's first filter, pressed open. */
function OpenFilter({ view }: { view: DashboardView }) {
  const work = useFilterDrafts(view, false, idle);
  if (work.selected === NONE) {
    work.select(0);
    return null;
  }
  return <FilterPanel work={work} />;
}

describe('dashboard-only choice restriction', () => {
  it('opens the saved child with its parent selected and respects dashboard locks', () => {
    function section(locked: boolean) {
      const client = new QueryClient();
      client.setQueryData(WORKSPACE_TREE_KEY, { projects: [], databases: access.databases });
      return renderToStaticMarkup(
        <QueryClientProvider client={client}>
          <OpenFilter view={{ ...dashboard, filters: toFilters([child, parent]), filters_locked: locked }} />
        </QueryClientProvider>,
      );
    }
    expect(section(false)).toContain('<option value="region" selected="">Region</option>');
    const locked = section(true);
    expect(locked).not.toContain(t('filterEditor.label'));
    expect(locked).not.toContain(t('filterEditor.preview'));
    expect(locked).not.toContain(t('filters.remove'));
  });

  it('distinguishes duplicate labels in the list and omits the technical name of a redacted query', () => {
    const hidden = query('hidden', 'Unavailable');
    hidden.kept = { name: 'hidden', label: hidden.label, kind: 'text', multiple: false, values_query: { project_id: 4 }, allowed_values: [] };
    const items = [city, parent, query('district', 'Region'), hidden];
    const list = renderToStaticMarkup(<FilterList drafts={items} selected={NONE} onSelect={idle} onAdd={idle} />);
    expect(list).toContain('Region (district)');
    expect(list).toContain('>Unavailable<');
    expect(list).not.toContain('hidden</');
  });
});

function removalScenario(unlink: boolean) {
  const client = new QueryClient();
  client.setQueryData(WORKSPACE_TREE_KEY, { projects: [], databases: access.databases });
  function Scenario() {
    const work = useFilterDrafts(dashboard, false, idle);
    const [step, setStep] = useState(0);
    const draft = work.drafts[work.selected];
    if (!draft) {
      if (step > 0) throw new Error('Missing selected filter');
      work.select(0);
      return null;
    }
    const edit = (change: Partial<FilterDraft>) =>
      work.change(work.drafts.map((item) => item === draft ? { ...item, ...change } : item));
    // Reproduce the editor echoing the selected child's SQL after focus has moved.
    const steps = [
      () => work.select(1),
      () => work.select(0),
      () => work.remove(work.selected),
      () => edit({ querySql: draft.querySql }),
    ];
    if (unlink) steps.push(() => edit({ dependsOn: undefined }));
    const next = steps[step];
    if (next) {
      next();
      setStep(step + 1);
      return null;
    }
    expect(work.selected).toBe(1);
    expect(toFilters(work.drafts)).toEqual(unlink ? toFilters([parent, city]) : dashboard.filters);
    expect(work.dirty).toBe(unlink);
    expect(work.update.isIdle).toBe(true);
    return <LinkedFilterField link={work.link} draft={draft} onChange={idle} />;
  }
  return renderToStaticMarkup(<QueryClientProvider client={client}><Scenario /></QueryClientProvider>);
}

describe('blocked parent removal', () => {
  it('keeps the warning attached to the selected child after SQL synchronization', () => {
    const html = removalScenario(false);
    const hint = html.match(/<select[^>]+aria-describedby="([^"]+)"/)?.[1];
    expect(hint).toBeDefined();
    expect(html).toContain(`<p id="${hint}" role="alert"`);
    const message = t('filterEditor.unlinkFirst').replace('{child}', child.label).replace('{parent}', parent.label);
    expect(html.replace(/<[^>]*>/g, '')).toContain(message);
    expect(html).toContain('<option value="region" selected="">Region</option>');
  });

  it('dismisses the warning when the user unlinks the child', () => {
    const html = removalScenario(true);
    expect(html).not.toContain('role="alert"');
    expect(html).toContain('<option value="" selected="">');
  });
});

describe('linked filter field', () => {
  it('adds one native field below the source on the dashboard only', () => {
    const items = [city, parent];
    const html = render(items, linkEditor(items, 0, access));
    expect(html.indexOf(t('filterEditor.label'))).toBeGreaterThan(html.indexOf(t('filters.source_query')));
    expect(html).toContain('<option value="" selected="">');
    expect(html).toContain('<option value="region">Region</option>');
    expect(render(items)).not.toContain(t('filterEditor.label'));
    expect(render([EMPTY_FILTER], linkEditor([EMPTY_FILTER], 0, access))).not.toContain(t('filterEditor.label'));
  });

  it('explains a disabled field without offering inaccessible parents', () => {
    const items = [city, { ...parent, querySql: '' }];
    const html = render(items, linkEditor(items, 0, access));
    expect(html).toMatch(/<select[^>]*disabled=""/);
    expect(html).toContain(t('filterEditor.needsParent'));
    expect(html).not.toContain('<option value="region"');
  });

  it('does not expose a hidden source or offer a link on a pinned dashboard', () => {
    const items = [city, parent];
    const html = render(items, linkEditor(items, 0, { ...access, blocked: true }));
    expect(html).toContain(t('filterEditor.pinned'));
    expect(html).not.toContain('<option value="region"');
    const held = { ...parent, kept: { name: 'region', label: 'Region', kind: 'text' as const, multiple: false, allowed_values: [] } };
    const hidden = [city, held];
    expect(render(hidden, linkEditor(hidden, 0, access))).not.toContain('<option value="region"');
  });

  it('shows the pending order instead of values and provides an explicit unlink choice', () => {
    const items = [child, parent];
    const html = render(items, { ...linkEditor(items, 0, access), focus: 'unlink' });
    expect(html).toContain('<option value="region" selected="">Region</option>');
    expect(html).toContain(t('filterEditor.none'));
    expect(html).toContain(t('filters.all'));
    expect(html).toContain('role="alert"');
    expect(html).toContain('role="status"');
    expect(html).not.toContain(t('filters.values_not_run'));
  });

  it('keeps a broken link repairable even if the source is no longer a query', () => {
    const items = [{ ...child, source: 'fixed' as const }, parent];
    const html = render(items, linkEditor(items, 0, access));
    expect(html).toContain(t('filterEditor.invalid'));
    expect(html).toContain(t('filterEditor.none'));
    expect(html).not.toMatch(/<select[^>]*disabled=""/);
  });

  it('does not offer the independent SQL preview for either side of a pair', () => {
    for (const draft of [child, parent]) {
      const html = renderToStaticMarkup(
        <QueryClientProvider client={new QueryClient()}>
          <LinkedFilterQuery draft={draft} databases={access.databases} onChange={idle} />
        </QueryClientProvider>,
      );
      expect(html).toContain(t('filters.values_sql'));
      expect(html).toContain('Demo');
      expect(html).not.toContain(t('filters.values_preview'));
    }
  });
});

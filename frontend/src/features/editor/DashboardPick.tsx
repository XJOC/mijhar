import { useId } from 'react';

import type { WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { folderOf, folderPaths, pathName } from '../workspace/treeModel';

interface DashboardPickProps {
  tree: WorkspaceTree;
  value: number | null;
  onChange: (id: number | null) => void;
}

/**
 * A card opened from the table explorer is on no dashboard yet, so "اللوحة" is required before it is saved
 * (PROJECT_PLAN section 8, "المحرر والمنشئ"). The select is warn-bordered until one is chosen.
 */
export function DashboardPick({ tree, value, onChange }: DashboardPickProps) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={`mt-1 inline-flex h-field max-w-full items-center gap-2 rounded-md border bg-panel ps-2.5 text-control focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent ${value === null ? 'border-warn' : 'border-seam'}`}
    >
      <span className="shrink-0 text-muted">{t('builder.dashboard')}</span>
      <select
        id={id}
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value === '' ? null : Number(event.target.value))}
        aria-label={t('builder.dashboard_label')}
        className="h-full min-w-0 cursor-pointer bg-transparent text-ink outline-none"
      >
        <option value="">{t('builder.dashboard_pick')}</option>
        {folderPaths(tree.projects)
          // A card goes on a dashboard of a folder the person builds in.
          .filter((path) => folderOf(path).can_build === true && folderOf(path).dashboards.length > 0)
          .map((path) => (
            <optgroup key={folderOf(path).id} label={pathName(path)}>
              {folderOf(path).dashboards.map((dashboard) => (
                <option key={dashboard.id} value={dashboard.id}>
                  {dashboard.title}
                </option>
              ))}
            </optgroup>
          ))}
      </select>
    </label>
  );
}

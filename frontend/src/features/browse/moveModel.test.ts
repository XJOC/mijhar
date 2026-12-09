import { describe, expect, it } from 'vitest';

import type { WorkspaceProject } from '../../api/types';
import { cardsReading, moveChoices } from './moveModel';

function project(id: number, name: string, folders: Array<[number, string]>): WorkspaceProject {
  return { id, name, slug: `p${String(id)}`, can_browse_tables: false, folders: folders.map(([folderId, folderName]) => ({ id: folderId, name: folderName, dashboards: [] })) };
}

const projects = [project(1, 'Shop', [[10, 'Sales'], [11, 'Ops']]), project(2, 'Fleet', [[20, 'Trips']])];

describe('moveChoices', () => {
  it('lists every folder under its project and marks the current one', () => {
    const choices = moveChoices(projects, 11, '');
    expect(choices.map((group) => group.folders.map((choice) => [choice.folder.id, choice.current]))).toEqual([
      [[10, false], [11, true]],
      [[20, false]],
    ]);
  });

  it('matches folder names, dropping a project left with none', () => {
    expect(moveChoices(projects, 10, 'trip').map((group) => group.project.id)).toEqual([2]);
  });

  it('keeps all the folders of a project whose own name matches', () => {
    expect(moveChoices(projects, 10, 'shop')[0]?.folders).toHaveLength(2);
  });

  it('finds nothing for text that matches none', () => {
    expect(moveChoices(projects, 10, 'zzz')).toEqual([]);
  });
});

describe('cardsReading', () => {
  it('counts the cards that query the project, not its text cards', () => {
    const widgets = [
      { project_id: 1, chart_type: 'bar' as const },
      { project_id: 1, chart_type: 'text' as const },
      { project_id: 2, chart_type: 'kpi' as const },
      { project_id: 1, chart_type: 'table' as const },
    ];
    expect(cardsReading(widgets, 1)).toBe(2);
    expect(cardsReading(widgets, 3)).toBe(0);
  });
});

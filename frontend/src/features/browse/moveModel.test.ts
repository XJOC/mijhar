import { describe, expect, it } from 'vitest';

import type { WorkspaceFolder } from '../../api/types';
import { folderChoices } from './moveModel';

function folder(id: number, name: string, folders: WorkspaceFolder[] = []): WorkspaceFolder {
  return { id, name, path_only: false, folders, dashboards: [] };
}

const projects = [folder(1, 'Shop', [folder(10, 'Sales', [folder(12, 'North', [folder(13, 'Riyadh')])]), folder(11, 'Ops')]), folder(2, 'Fleet', [folder(20, 'Trips')])];

const rows = (choices: ReturnType<typeof folderChoices>) => choices.map((choice) => `${'.'.repeat(choice.depth)}${choice.name}${choice.current ? '*' : ''}`);

describe('folderChoices', () => {
  it('lists every folder indented by depth and marks the current one', () => {
    expect(rows(folderChoices(projects, { current: 12 }))).toEqual(['Shop', '.Sales', '..North*', '...Riyadh', '.Ops', 'Fleet', '.Trips']);
  });

  it('leaves out the folder being moved and everything under it', () => {
    expect(rows(folderChoices(projects, { current: 1, without: 10 }))).toEqual(['Shop*', '.Ops', 'Fleet', '.Trips']);
  });

  it('keeps the folders above a match, and what is under it', () => {
    expect(rows(folderChoices(projects, { current: null, text: 'north' }))).toEqual(['Shop', '.Sales', '..North', '...Riyadh']);
    expect(rows(folderChoices(projects, { current: null, text: 'trip' }))).toEqual(['Fleet', '.Trips']);
  });

  it('keeps all of a project whose own name matches', () => {
    expect(folderChoices(projects, { current: null, text: 'shop' })).toHaveLength(5);
  });

  it('finds nothing for text that matches none', () => {
    expect(folderChoices(projects, { current: null, text: 'zzz' })).toEqual([]);
  });
});

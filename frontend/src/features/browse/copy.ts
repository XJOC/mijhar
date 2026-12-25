// Copying a dashboard or a question: what is offered, where it may go and what is sent.

import { apiGet, apiSend } from '../../api/client';
import { createQuestion } from '../../api/questions';
import type { Dashboard, Question, QuestionBody, WorkspaceFolder } from '../../api/types';
import { t } from '../../i18n';
import { filtersToSend, isListFilter } from '../dashboards/filters';
import { questionFolders } from '../questions/access';
import { folderOf, type FolderPath } from '../workspace/treeModel';

export const copyName = (title: string): string => t('copy.name').replace('{name}', title);

/** The folders a copy may go to, those they build in, and the first choice: the original's own. */
export function copyFolders(projects: readonly WorkspaceFolder[], admin: boolean, source: number): { folders: FolderPath[]; preset: number | null } {
  const folders = questionFolders(projects, admin);
  const own = folders.find((path) => folderOf(path).id === source) ?? folders[0];
  return { folders, preset: own === undefined ? null : folderOf(own).id };
}

export function copyDashboard(id: number, folderId: number, title: string) {
  return apiSend<Dashboard>('POST', `/admin/dashboards/${String(id)}/copy`, { folder_id: folderId, title });
}

/**
 * Whether the reader was sent everything a copy carries. SQL is left out for who does not use its database, and a
 * copy saved without it would lose the query or a filter's list without a word.
 */
export function canCopyQuestion(question: Question): boolean {
  return question.sql_query !== undefined && question.filters.every((filter) => !isListFilter(filter) || filter.values_query?.sql !== undefined);
}

export function questionCopyBody(question: Question, folderId: number, title: string): QuestionBody {
  return {
    folder_id: folderId,
    title,
    chart_type: question.chart_type,
    project_id: question.project_id,
    sql_query: question.sql_query ?? '',
    builder: question.builder ?? null,
    rows_sql: question.rows_sql ?? null,
    visual_config: question.visual_config,
    filters: filtersToSend(question.filters),
  };
}

/** Read again at the moment of copying, so the copy is of the question as it is saved now. */
export async function copyQuestion(id: number, folderId: number, title: string) {
  const question = await apiGet<Question>(`/questions/${String(id)}`);
  return createQuestion(questionCopyBody(question, folderId, title));
}

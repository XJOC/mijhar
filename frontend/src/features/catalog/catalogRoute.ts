import { accessKey } from '../../api/session';
import type { Me, Question, WorkspaceTree } from '../../api/types';
import { authorable, questionFolders } from '../questions/access';
import { folderOf } from '../workspace/treeModel';

type Destination = { projectId: number; folderId: number };
type Task = { questionId: number; modelId?: never; metrics?: never } |
  { modelId?: number; metrics?: boolean; questionId?: never };
export type CatalogRoute = Destination & Task;

export function catalogPath({ projectId, folderId }: Destination, task: Task = {}) {
  const params = new URLSearchParams({ project: String(projectId), folder: String(folderId) });
  if (task.questionId !== undefined) params.set('question', String(task.questionId));
  if (task.modelId !== undefined) params.set('model', String(task.modelId));
  if (task.metrics) params.set('view', 'metrics');
  return `/catalog?${params.toString()}`;
}

function readId(value: string | null) {
  if (!value || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

export function readCatalogRoute(params: URLSearchParams): CatalogRoute | null {
  const allowed = new Set(['project', 'folder', 'model', 'question', 'view']);
  for (const name of params.keys()) if (!allowed.delete(name)) return null;

  const projectId = readId(params.get('project'));
  const folderId = readId(params.get('folder'));
  if (!projectId || !folderId) return null;
  if (params.has('question')) {
    const questionId = readId(params.get('question'));
    if (!questionId || params.has('model') || params.has('view')) return null;
    return { projectId, folderId, questionId };
  }
  const metrics = params.get('view') === 'metrics';
  if (!metrics && params.has('view')) return null;
  if (!params.has('model')) return { projectId, folderId, metrics };
  const modelId = readId(params.get('model'));
  return modelId ? { projectId, folderId, modelId, metrics } : null;
}

export function catalogDestinations(me: Me, tree: WorkspaceTree, projectId: number) {
  const database = tree.databases.find((db) => db.id === projectId);
  if (!me.access_revision || !database?.is_active || database.kind !== 'mysql' || !authorable(database)) return null;
  const admin = me.role === 'admin';
  return { database, admin, folders: questionFolders(tree.projects, admin) };
}

export function catalogAccess(me: Me, tree: WorkspaceTree, route: CatalogRoute) {
  const context = catalogDestinations(me, tree, route.projectId);
  if (!context || (!context.admin && route.questionId !== undefined)) return null;
  const { database, admin, folders } = context;
  const path = folders.find((item) => folderOf(item).id === route.folderId);
  return path ? { folder: folderOf(path), database, admin, identity: accessKey(me) } : null;
}

/** Where an admin makes a model of this saved question; null when it cannot be one, or is not theirs to. */
export function modelSetupPath(me: Me, tree: WorkspaceTree, question: Question): string | null {
  const destination = { projectId: question.project_id, folderId: question.folder_id };
  const task = { questionId: question.id };
  return catalogAccess(me, tree, { ...destination, ...task }) && isModelSource(question, destination.projectId) ? catalogPath(destination, task) : null;
}

// Only screen out known non-sources here. The server checks the stored query and live schema.
export function isModelSource(question: Question, projectId: number) {
  if (!question.can_build || question.lock !== null || question.project_id !== projectId ||
      !question.builder?.table || question.rows_sql != null || question.filters.some((filter) => filter.values_query != null)) return false;
  let stages = 0;
  for (let stage: Question['builder'] = question.builder; stage; stage = stage.source) {
    if (++stages >= 5 || stage.computed.length || stage.conditions.some((condition) => condition.op.startsWith('filter'))) return false;
  }
  return true;
}

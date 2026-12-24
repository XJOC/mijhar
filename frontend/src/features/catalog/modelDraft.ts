import { applyModel, discardReview, previewModel } from '../../api/catalog';
import { ApiError } from '../../api/client';
import type {
  FieldDraft, Meaning, Model, ModelDraft, ModelField, ModelSourceColumns,
} from '../../api/catalogTypes';
import type { MessageKey } from '../../i18n';
import { columnKind, isDecimal } from '../builder/columnKind';

export type Columns = ModelSourceColumns['columns'];
export type Source = { questionId: number; projectId: number; folderId: number };
export type EditField = Omit<FieldDraft, 'meaning'> & { meaning: Meaning | ''; confirmedIdentifier?: boolean };
export type Draft = Omit<ModelDraft, 'fields'> & { fields: EditField[] };
export const MAX_FIELDS = 200;
const MAX_BYTES = 64 * 1024;

export function meaningsFor(type: string): Meaning[] {
  if (columnKind(type) === 'date') return ['date'];
  if (columnKind(type) === 'text') return ['dimension', 'identifier'];
  if (type === 'year') return ['dimension'];
  if (isDecimal(type)) return ['quantity', 'money'];
  if (['float', 'double', 'real'].includes(type)) return ['quantity'];
  return columnKind(type) === 'number' ? ['identifier', 'dimension', 'quantity', 'money'] : [];
}

export function newField(column: string): EditField {
  return { column, label: column, description: '', meaning: '' };
}

export function createDraft(source: Source, model: Model | null, columns: Columns): Draft {
  const definition = model?.definition;
  const fields = definition?.fields.map(({ key, label, column, data_type, meaning, unit, description }) => ({
    key, label, description, meaning, unit: unit ?? undefined,
    confirmedIdentifier: meaning === 'identifier',
    column: columns.some(c => c.name === column && c.type === data_type) ? column : '',
  })) ?? columns.slice(0, MAX_FIELDS).map(c => newField(c.name));
  return {
    question_id: source.questionId, project_id: source.projectId, folder_id: source.folderId,
    revision: model?.revision ?? 0, name: definition?.name ?? '',
    description: definition?.description ?? '', grain: definition?.grain ?? '', fields,
  };
}

export function previousField(model: Model | null, field: EditField) {
  return model?.definition.fields.find(f => f.key === field.key);
}

export function isReplacement(previous: ModelField | undefined, column: string, type: string) {
  return !!previous && (previous.column !== column || previous.data_type !== type);
}

function validText(text: string, max: number) {
  return !!text.trim() && [...text].length <= max && !/\p{Cc}/u.test(text);
}

export function textError(text: string, max: number) {
  return validText(text, max) ? undefined : 'modelsUi.required';
}

type Errors = Partial<Record<'column' | 'label' | 'description' | 'meaning' | 'unit', MessageKey>>;

export function fieldErrors(field: EditField, type: string, previous?: ModelField): Errors {
  const errors: Errors = {};
  const { meaning, unit } = field;
  if (!field.column || !type) errors.column = 'modelsUi.selectReplacement';
  if (!validText(field.label, 120)) errors.label = 'modelsUi.required';
  if (!validText(field.description, 2000)) errors.description = 'modelsUi.required';
  if (!meaning || (type && !meaningsFor(type).includes(meaning))) {
    errors.meaning = 'modelsUi.chooseMeaning';
  } else if (meaning === 'identifier' && columnKind(type) === 'number' && !field.confirmedIdentifier) {
    errors.meaning = 'modelsUi.notSummable';
  }
  const currency = unit === 'riyal' || unit === 'halala';
  if (meaning === 'quantity') {
    if (!unit || !validText(unit, 64) || ['riyal', 'halala'].includes(unit.trim())) errors.unit = 'modelsUi.quantityRequired';
  } else if (meaning === 'money' ? !currency : unit != null) {
    errors.unit = 'modelsUi.invalidUnit';
  }
  if (previous && field.column && isReplacement(previous, field.column, type)) {
    if (previous.meaning !== meaning || (previous.unit ?? '') !== (unit?.trim() ?? '')) {
      errors.column = 'modelsUi.sameMeaning';
    }
  }
  return errors;
}

export function errorsFor(draft: Draft, model: Model | null, columns: Columns) {
  const labels = draft.fields.map(field => field.label.trim().toLowerCase());
  return draft.fields.map((field, i) => {
    const type = columns.find(c => c.name === field.column)?.type ?? '';
    const errors = fieldErrors(field, type, previousField(model, field));
    if (field.label.trim() && labels.indexOf(field.label.trim().toLowerCase()) !== i) {
      errors.label = 'modelsUi.uniqueLabel';
    }
    return errors;
  });
}

// Build a fresh wire value. Only the server can attest to the origin of a field.
export function prepareDraft(draft: Draft, model: Model | null, columns: Columns): ModelDraft | null {
  if (draft.revision !== (model?.revision ?? 0) ||
    (model && (model.project_id !== draft.project_id || model.question_id !== draft.question_id))) return null;
  if (!validText(draft.name, 120) || !validText(draft.grain, 500) || !validText(draft.description, 2000)) return null;
  if (!draft.fields.length || draft.fields.length > MAX_FIELDS) return null;
  if (errorsFor(draft, model, columns).some(errors => Object.keys(errors).length)) return null;
  const used = new Set<string>();
  const expected = new Set(model?.definition.fields.map(f => f.key));
  const fields: FieldDraft[] = [];
  for (const { key, label, column, description, meaning, unit } of draft.fields) {
    if (!meaning || used.has(column.toLowerCase()) || (key && !expected.delete(key))) return null;
    used.add(column.toLowerCase());
    fields.push({
      ...(key && { key }), column, label: label.trim(), description: description.trim(),
      meaning, ...(unit && { unit: unit.trim() }),
    });
  }
  if (expected.size) return null;
  const result = {
    ...draft, fields, name: draft.name.trim(), description: draft.description.trim(), grain: draft.grain.trim(),
  };
  return new TextEncoder().encode(JSON.stringify(result)).byteLength > MAX_BYTES ? null : result;
}

export function reviewFields(draft: ModelDraft, model: Model | null, columns: Columns) {
  return draft.fields.flatMap(next => {
    const previous = previousField(model, next);
    const type = columns.find(c => c.name === next.column)?.type ?? '';
    const rebound = isReplacement(previous, next.column, type);
    if (previous && !rebound && previous.label === next.label && previous.description === next.description &&
      previous.meaning === next.meaning && (previous.unit ?? '') === (next.unit ?? '')) return [];
    return [{ previous, next, type, rebound }];
  });
}

// A review belongs to one open editor. Leaving or going back releases it,
// including a response delivered after the editor was replaced.
export async function reviewModel(draft: ModelDraft, signal: AbortSignal, onDiscardError?: (error: unknown) => void) {
  const { review_id, affected, sample } = await previewModel(draft, signal);
  const release = () => {
    // An unreachable server will expire the receipt itself.
    void discardReview({ review_id }).catch(error => onDiscardError?.(error));
  };
  if (signal.aborted) {
    release();
    return;
  }
  if (sample.columns.length !== draft.fields.length || affected.length > 500 || sample.rows.length > 10 ||
    sample.columns.some((name, index) => draft.fields[index]?.column !== name) ||
    sample.rows.some(row => row.length !== draft.fields.length)) {
    release();
    throw new ApiError(409, null);
  }
  signal.addEventListener('abort', release, { once: true });
  let used = false;
  function approve() {
    if (used || signal.aborted) return;
    used = true;
    signal.removeEventListener('abort', release);
    return applyModel({ review_id, draft });
  }
  return { draft, affected, sample, approve };
}

export type Proposal = NonNullable<Awaited<ReturnType<typeof reviewModel>>>;

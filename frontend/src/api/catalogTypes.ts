import type { QueryResult } from './types';

export type Meaning = 'identifier' | 'dimension' | 'date' | 'quantity' | 'money';

export interface ModelSourceColumns {
  columns: { name: string; type: string }[];
}

export interface FieldDraft {
  key?: string;
  column: string;
  label: string;
  description: string;
  meaning: Meaning;
  unit?: string;
}

export interface ModelDraft {
  question_id: number;
  project_id: number;
  folder_id: number;
  revision: number;
  name: string;
  description: string;
  grain: string;
  fields: FieldDraft[];
}

export interface ModelField extends FieldDraft {
  key: string;
  data_type: string;
  stamp: string;
}

export interface ModelDefinition {
  name: string;
  description: string;
  grain: string;
  row_stamp: string;
  fields: ModelField[];
}

export interface Model {
  id: number;
  question_id: number;
  project_id: number;
  revision: number;
  active: boolean;
  definition: ModelDefinition;
}

export interface Review {
  review_id: string;
}

export interface Apply<T> extends Review {
  draft: T;
}

export interface ModelReview extends Review {
  affected: string[];
  sample: QueryResult;
}

export interface Stop {
  id: number;
  revision: number;
}

export type Operation = 'count' | 'sum';

export interface ModelStep {
  operation: Operation;
  field?: string;
  filter_field?: string;
  filter_value?: string;
}

export interface NewDerived {
  model_id: number;
  revision: number;
  folder_id: number;
  name: string;
  step: ModelStep;
}

export interface ModelQuestion {
  id: number;
  model_id: number;
  folder_id: number;
  name: string;
  step: ModelStep;
}

export interface MetricFormula {
  unit: string;
  gross: string;
  returns: string;
  discounts?: string;
}

export interface MetricDraft {
  id?: number;
  revision: number;
  model_id: number;
  name: string;
  formula: MetricFormula;
}

export interface Metric extends MetricDraft {
  id: number;
  readonly active?: false;
}

export interface Impact {
  widget_id: number;
  dashboard: string;
  scope: string;
  before?: string;
  after?: string;
  delta?: string;
}

export interface MetricReview extends Review {
  uses: Impact[];
}

export interface MetricBindings {
  branch_field?: string;
  branch_value?: string;
  date_field?: string;
  from?: string;
  to?: string;
}

export interface MetricUse {
  widget_id: number;
  metric_id: number;
  bindings: MetricBindings;
}

export interface NewPlacement {
  metric_id: number;
  revision: number;
  dashboard_id: number;
  tab_id?: number;
  title: string;
  bindings: MetricBindings;
}

export interface Placed {
  widget_id: number;
}

import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';

import type { BuilderDef } from '../../api/builder';
import type { ChartType, DashboardFilter, FilterValues, PreviewSource, QueryResult, Schema, VisualConfig } from '../../api/types';
import { autoPreview } from '../builder/autoPreview';
import { builderLines, builderSql } from '../builder/builderSql';
import { hasSummary, hasTable, isBare, rankNewPair } from '../builder/defOps';
import { columnInfo } from '../builder/columnInfo';
import { relabel, stageLabels, suggestedName, type NameSource } from '../builder/outputNames';
import { stageSchema } from '../builder/stages';
import { rowsOf } from '../builder/starters';
import { newLines } from '../builder/linkedSqlMarks';
import { findMissing } from '../builder/missing';
import { previewQuestion, previewText } from '../builder/previewSql';
import { suggestVisual, type VisualSuggestion } from '../builder/suggestVisual';
import { useBuilderSchema, useLabelIndex } from '../builder/useBuilderData';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { initialHistory, record, travel } from './builderHistory';
import { heldDrawing } from './heldDrawing';
import { forAnswer, pivotTotals } from './matrixSuggestion';
import { useBuilderPreview } from './useBuilderPreview';
import type { Preview } from './usePreview';
import { visualOnType } from './typeConfig';
import { withType, type WidgetForm } from './widgetInput';

interface BuilderCardInput {
  form: WidgetForm;
  setForm: Dispatch<SetStateAction<WidgetForm>>;
  isNew: boolean;
  preview: Preview;
  filters: readonly DashboardFilter[];
  values: FilterValues;
  access: CardAccess;
}

/**
 * What the person may write of the card (PROJECT_PLAN 2.32): all of it (the admin), all of it but a question's SQL,
 * which the server writes (whoever uses its database), or its looks only (anyone else who builds there).
 */
export type CardAccess = 'admin' | 'uses' | 'looks';

/** How long the lines a choice just wrote keep their wash (docs/design/builder.md, The pill-to-SQL link). */
const WASH_MS = 1400;

/** The preview of someone who is not the admin sends the question, and the server writes its SQL. */
export function questionToPreview(def: BuilderDef): PreviewSource {
  return { builder: previewQuestion(def) };
}

/** The question itself when its preview is capped: what the files of the result hold. */
function wholeQuestion(def: BuilderDef | null, capped: boolean, access: CardAccess): PreviewSource | null {
  if (def === null || !capped) {
    return null;
  }
  return access === 'uses' ? { builder: def } : { sql: builderSql(def) };
}

/** The form with the suggested type and the columns it reads: x the first breakdown, the values the first measure. */
export function applySuggestion(form: WidgetForm, suggestion: VisualSuggestion, isNew: boolean): WidgetForm {
  const { type, x, y, money, col_col } = suggestion;
  const typed = withType(form, type, isNew);
  const visual = { ...visualOnType(type, typed.visual_config), x, y, money };
  if (type !== 'pivot' || col_col === undefined) return { ...typed, visual_config: visual };
  // The totals go with the measure, which may be another one now.
  delete visual.totals;
  return { ...typed, visual_config: { ...visual, col_col, ...pivotTotals(form.builder, y[0]) } };
}

function drawsAs({ chart_type: type, visual_config: visual }: WidgetForm, suggestion: VisualSuggestion): boolean {
  return type === suggestion.type && (suggestion.col_col === undefined || visual.col_col === suggestion.col_col);
}

/** The drawing the question calls for, as its own answer allows it. */
function useSuggestion(def: BuilderDef | null, schema: Schema | undefined, answer: QueryResult | null, drawn: ChartType): VisualSuggestion | null {
  return useMemo(
    () => (def === null || schema === undefined || !hasTable(def) ? null : forAnswer(suggestVisual(def, schema), answer, drawn)),
    [def, schema, answer, drawn],
  );
}

/** The lines the latest change wrote, for one wash; empty before the first change and after 1.4 seconds. */
function useFreshLines(text: string): number[] {
  const previous = useRef<string | null>(null);
  const [fresh, setFresh] = useState<number[]>([]);
  useEffect(() => {
    const before = previous.current;
    previous.current = text;
    if (before === null || before === text) {
      return undefined;
    }
    const split = (joined: string) => (joined === '' ? [] : joined.split('\n'));
    setFresh(newLines(split(before), split(text)));
    const timer = setTimeout(() => setFresh([]), WASH_MS);
    return () => clearTimeout(timer);
  }, [text]);
  return fresh;
}

/** The way out to hand-written SQL and back (docs/design/builder.md, "Moving to SQL"). */
function useDetach(def: BuilderDef | null, setForm: BuilderCardInput['setForm']) {
  const [warning, setWarning] = useState(false);
  const [detachedFrom, setDetachedFrom] = useState<BuilderDef | null>(null);
  return {
    warning,
    askDetach: () => setWarning(true),
    stay: () => setWarning(false),
    /** "فصل وتحرير SQL": the card becomes SQL, and the question waits in case the person goes back before saving. */
    detach: () => {
      setDetachedFrom(def);
      setWarning(false);
      setForm((current) => ({ ...current, builder: null }));
    },
    canReattach: detachedFrom !== null,
    /** "رجوع إلى المنشئ": the hand edits are thrown away and the question comes back. */
    reattach: () => {
      if (detachedFrom !== null) {
        setForm((current) => ({ ...current, builder: detachedFrom, sql_query: builderSql(detachedFrom) }));
        setDetachedFrom(null);
      }
    },
    /** "اكتب SQL بنفسك" from an empty question: nothing to lose, so nothing is asked. */
    startSql: () => setForm((current) => ({ ...current, builder: null })),
  };
}

/**
 * Until a person picks a type, the question's own suggestion is applied after every change; after that it is
 * only offered, for as long as the pick shows all of the question. A saved card has been picked already.
 */
function useSuggestedType(form: WidgetForm, setForm: BuilderCardInput['setForm'], isNew: boolean, suggestion: VisualSuggestion | null) {
  const [picked, setPicked] = useState(!isNew);
  /** The last pick a change of the question took away, with the question it stood on. */
  const [left, setLeft] = useState<WidgetForm | null>(null);
  /** The form over a new question: its columns named, drawn as `held` or, with nothing picked, as suggested. */
  const written = (current: WidgetForm, before: BuilderDef | null, next: BuilderDef, names: NameSource, suggested: VisualSuggestion | null, held: VisualConfig | null = null) => {
    const visual_config = relabel(held ?? current.visual_config, before, next, names);
    const named = { ...current, builder: next, sql_query: builderSql(next), visual_config };
    return held === null && suggested !== null ? applySuggestion(named, forAnswer(suggested, null, current.chart_type), isNew) : named;
  };
  const write = (next: BuilderDef, names: NameSource, suggested: VisualSuggestion | null) => {
    if (left !== null && left.builder === next) {
      // Undone: the drawing comes back as it was set.
      const { chart_type, visual_config, height, sql_query } = left;
      setForm((current) => ({ ...current, builder: next, chart_type, visual_config, height, sql_query }));
      setPicked(true);
      setLeft(null);
      return;
    }
    const held = picked && form.builder !== null && suggested !== null ? heldDrawing(form, form.builder, next, suggested.money) : null;
    if (picked && held === null && suggested !== null) {
      setPicked(false);
      setLeft(form);
    }
    setForm((current) => written(current, current.builder, next, names, suggested, held));
  };
  return {
    picked,
    /** The form as the answer calls for it to be drawn; null when it is, and once a person has picked. */
    redrawn: picked || suggestion?.reason !== 'two_breakdowns' || drawsAs(form, suggestion) ? null : applySuggestion(form, suggestion, isNew),
    written,
    write,
    /**
     * Another type is a pick, and going back to the suggested one hands the choice back to the question. So are the
     * sides and totals of a coloured table set by hand, which the next change must not turn back.
     */
    onUserForm: (next: WidgetForm) => {
      if (next.chart_type !== form.chart_type) {
        setPicked(!isNew || next.chart_type !== suggestion?.type);
      } else if (next.chart_type === 'pivot' && (['x', 'col_col', 'totals'] as const).some((key) => next.visual_config[key] !== form.visual_config[key])) {
        setPicked(true);
      }
      setForm(next);
    },
    applySuggested: () => {
      if (suggestion !== null) {
        setForm((current) => applySuggestion(current, suggestion, isNew));
      }
    },
  };
}

function useHistory(def: BuilderDef | null, project: number, write: (next: BuilderDef) => void, settle: (before: BuilderDef, next: BuilderDef) => BuilderDef) {
  const [stack, setStack] = useState({ project, state: initialHistory });
  const history = stack.project === project ? stack.state : initialHistory;
  const move = (back: boolean) => {
    const entry = def && travel(history, def, back);
    if (entry) {
      setFolded(false);
      setStack({ project, state: entry.state });
      write(entry.next);
    }
  };
  const [folded, setFolded] = useState(false);
  return {
    folded: folded && def !== null && hasTable(def),
    toggleSteps: () => setFolded((value) => !value),
    undo: history.past.length ? () => move(true) : undefined,
    redo: history.future.length ? () => move(false) : undefined,
    setDef: (next: BuilderDef) => {
      if (!def || def === next) return;
      setStack({ project, state: record(history, def) });
      setFolded(false);
      write(settle(def, next));
    },
  };
}

/** A person's change, with what the builder adds to it. Undo and redo put back exactly what was. */
function settler(tables: Schema | undefined) {
  return (before: BuilderDef, next: BuilderDef) =>
    tables === undefined ? next : rankNewPair(before, next, (column) => columnInfo(next, stageSchema(next, tables), column)?.kind === 'text');
}

/**
 * A new question opened on a table before the table was read, so it knew neither which of its rows are the newest nor
 * what the admin calls its columns. Null when there is nothing to add to what it opened with.
 */
function lateStart(def: BuilderDef, tables: Schema, untouched: boolean, written: (next: BuilderDef) => WidgetForm): WidgetForm | null {
  const rows = untouched && isBare(def) ? rowsOf(def.table, tables) : def;
  const next = rows.sort.length > def.sort.length ? rows : def;
  const form = written(next);
  return next === def && form.visual_config.table_columns === undefined ? null : form;
}

/** The tables the question reads, and the words for them: the admin's, and an earlier stage's for its results. */
function useQuestionTables(project: number, def: BuilderDef | null) {
  const physical = useBuilderSchema(project, def !== null);
  const derived = useMemo(() => def?.source && physical.data ? stageSchema(def, physical.data) : null, [def, physical.data]);
  const schema = physical.isSuccess && derived ? { ...physical, data: derived } : physical;
  const { index, settled } = useLabelIndex(project, schema.data, def !== null);
  const labels = useMemo(() => stageLabels(def, { labels: index, schema: schema.data }), [def, index, schema.data]);
  return {
    physical,
    schema,
    labels,
    /** The admin's names were read, or could not be. */
    settled,
    /** The same for a question that is about to take this one's place. */
    namesOf: (next: BuilderDef): NameSource => {
      const tables = physical.data === undefined ? undefined : stageSchema(next, physical.data);
      return { labels: stageLabels(next, { labels: index, schema: tables }), schema: tables };
    },
  };
}

/** What the preview runs, and when. */
function useQuestionPreview({ form, preview, filters, values, access }: BuilderCardInput, def: BuilderDef | null, schema: Schema | undefined) {
  const missing = useMemo(() => (def === null || schema === undefined ? [] : findMissing(def, schema, filters)), [def, schema, filters]);
  const verdict = def === null || schema === undefined ? null : autoPreview(def, schema);
  const text = def === null || !hasTable(def) ? null : previewText(def);
  const runnable = def !== null && hasTable(def) && schema !== undefined && missing.length === 0;
  const { runNow } = useBuilderPreview({
    sql: text?.sql ?? null,
    question: access !== 'uses' || def === null || text === null ? null : questionToPreview(def),
    whole: wholeQuestion(def, text?.capped === true, access),
    projectId: form.project_id,
    filters,
    values,
    preview,
    runnable,
    auto: verdict?.auto === true,
  });
  return {
    missing,
    verdict,
    runnable,
    runNow,
    /** The preview shows only the first 100 rows of a question with no summary. */
    capped: text?.capped === true,
    /** What the preview sends, which the editor compares with what ran. */
    previewSql: text?.sql ?? null,
  };
}

/**
 * Everything the editor knows about a builder card: the question, what is gone from it, the preview, the type
 * the question suggests, and the way out to hand-written SQL and back (PROJECT_PLAN section 8, "المحرر والمنشئ").
 */
export function useBuilderCard(input: BuilderCardInput) {
  const { form, setForm, isNew, preview, values, access } = input;
  // A card whose looks alone are theirs keeps its question as saved, and the builder stays shut.
  const tree = useWorkspaceTree();
  const limited = access !== 'admin' && tree.data?.databases.some((db) => db.id === form.project_id && db.builder_only) === true;
  const def = access === 'looks' ? null : form.builder;
  const { physical, schema, labels, settled, namesOf } = useQuestionTables(form.project_id, def);
  const question = useQuestionPreview(input, def, schema.data);
  const answer = preview.ranSql === question.previewSql ? preview.result : null;
  const suggestion = useSuggestion(def, schema.data, answer, form.chart_type);
  const lines = def === null ? [] : builderLines(def);
  const type = useSuggestedType(form, setForm, isNew, suggestion);
  const write = (next: BuilderDef) => {
    if (!hasTable(next)) preview.reset();
    const names = namesOf(next);
    type.write(next, names, names.schema === undefined || !hasTable(next) ? null : suggestVisual(next, names.schema));
  };
  const history = useHistory(def, form.project_id, write, settler(physical.data));
  const untouched = history.undo === undefined && history.redo === undefined;
  const late = isNew && settled && def !== null && hasTable(def) && !hasSummary(def) && form.visual_config.table_columns === undefined;
  return {
    ...useDetach(def, setForm),
    ...question,
    limited,
    /** The admin suggests values with SQL; anyone else with a question, as the contract has it. */
    admin: access === 'admin',
    active: def !== null,
    def,
    schema,
    labels,
    lines,
    fresh: useFreshLines(lines.map((line) => line.text).join('\n')),
    /** The question has no table, or names something that is gone. */
    broken: def !== null && (!hasTable(def) || question.missing.length > 0),
    /** The name the question's own words make; empty before a table is chosen. */
    name: def === null ? '' : suggestedName(def, { labels, schema: schema.data }),
    /** The form with what was read after it was written: the table's names, then the answer. Null when nothing is new. */
    opening: late && physical.data !== undefined
      ? lateStart(def, physical.data, untouched, (next) => type.written(form, null, next, namesOf(next), suggestion))
      : answer && type.redrawn,
    suggestion,
    picked: type.picked,
    onUserForm: type.onUserForm,
    applySuggested: type.applySuggested,
    ...history,
    values,
  };
}

export type BuilderCard = ReturnType<typeof useBuilderCard>;

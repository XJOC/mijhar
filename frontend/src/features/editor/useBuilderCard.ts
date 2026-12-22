import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';

import type { BuilderDef } from '../../api/builder';
import type { DashboardFilter, FilterValues, PreviewSource, Schema } from '../../api/types';
import { autoPreview } from '../builder/autoPreview';
import { builderLines, builderSql } from '../builder/builderSql';
import { hasTable, rankNewPair } from '../builder/defOps';
import { columnInfo } from '../builder/columnInfo';
import { relabel } from '../builder/outputNames';
import type { LabelIndex } from '../builder/labels';
import { stageSchema } from '../builder/stages';
import { newLines } from '../builder/linkedSqlMarks';
import { findMissing } from '../builder/missing';
import { previewQuestion, previewText } from '../builder/previewSql';
import { suggestVisual, type VisualSuggestion } from '../builder/suggestVisual';
import { useBuilderSchema, useLabelIndex } from '../builder/useBuilderData';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { initialHistory, record, travel } from './builderHistory';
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
  const typed = withType(form, suggestion.type, isNew);
  return {
    ...typed,
    visual_config: { ...visualOnType(suggestion.type, typed.visual_config), x: suggestion.x, y: suggestion.y, money: suggestion.money },
  };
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
 * only offered. A saved card has been picked already.
 */
function useSuggestedType(form: WidgetForm, setForm: BuilderCardInput['setForm'], isNew: boolean, suggestion: VisualSuggestion | null, labels: LabelIndex) {
  const [picked, setPicked] = useState(!isNew);
  return {
    picked,
    /** Writes the new question into the form, with the suggested type while none was picked. */
    write: (next: BuilderDef, nextSuggestion: VisualSuggestion | null) =>
      setForm((current) => {
        const written = { ...current, builder: next, sql_query: builderSql(next), visual_config: relabel(current.visual_config, current.builder, next, labels) };
        return !picked && nextSuggestion !== null ? applySuggestion(written, nextSuggestion, isNew) : written;
      }),
    /** Any change of the card's type by a person is a pick. */
    onUserForm: (next: WidgetForm) => {
      if (next.chart_type !== form.chart_type) {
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
 * Everything the editor knows about a builder card: the question, what is gone from it, the preview, the type
 * the question suggests, and the way out to hand-written SQL and back (PROJECT_PLAN section 8, "المحرر والمنشئ").
 */
export function useBuilderCard({ form, setForm, isNew, preview, filters, values, access }: BuilderCardInput) {
  // A card whose looks alone are theirs keeps its question as saved, and the builder stays shut.
  const tree = useWorkspaceTree();
  const limited = access !== 'admin' && tree.data?.databases.some((db) => db.id === form.project_id && db.builder_only) === true;
  const def = access === 'looks' ? null : form.builder;
  const physical = useBuilderSchema(form.project_id, def !== null);
  const derived = useMemo(() => def?.source && physical.data ? stageSchema(def, physical.data) : null, [def, physical.data]);
  const schema = physical.isSuccess && derived ? { ...physical, data: derived } : physical;
  const labels = useLabelIndex(form.project_id, schema.data, def !== null);
  const missing = useMemo(
    () => (def === null || schema.data === undefined ? [] : findMissing(def, schema.data, filters)),
    [def, schema.data, filters],
  );
  const verdict = def === null || schema.data === undefined ? null : autoPreview(def, schema.data);
  const text = def === null || !hasTable(def) ? null : previewText(def);
  const runnable = def !== null && hasTable(def) && schema.data !== undefined && missing.length === 0;
  const asked = access !== 'uses' || def === null || text === null ? null : questionToPreview(def);
  const { runNow } = useBuilderPreview({
    sql: text?.sql ?? null,
    question: asked,
    whole: wholeQuestion(def, text?.capped === true, access),
    projectId: form.project_id,
    filters,
    values,
    preview,
    runnable,
    auto: verdict?.auto === true,
  });
  const suggestion = def === null || schema.data === undefined || !hasTable(def) ? null : suggestVisual(def, schema.data);
  const lines = def === null ? [] : builderLines(def);
  const type = useSuggestedType(form, setForm, isNew, suggestion, labels);
  const write = (next: BuilderDef) => {
    if (!hasTable(next)) preview.reset();
    type.write(next, physical.data === undefined || !hasTable(next) ? null : suggestVisual(next, stageSchema(next, physical.data)));
  };
  return {
    ...useDetach(def, setForm),
    limited,
    /** The admin suggests values with SQL; anyone else with a question, as the contract has it. */
    admin: access === 'admin',
    active: def !== null,
    def,
    schema,
    labels,
    missing,
    verdict,
    lines,
    fresh: useFreshLines(lines.map((line) => line.text).join('\n')),
    /** The preview shows only the first 100 rows of a question with no summary. */
    capped: text?.capped === true,
    /** What the preview sends, which the editor compares with what ran. */
    previewSql: text?.sql ?? null,
    runnable,
    /** The question has no table, or names something that is gone. */
    broken: def !== null && (!hasTable(def) || missing.length > 0),
    runNow,
    suggestion,
    picked: type.picked,
    onUserForm: type.onUserForm,
    applySuggested: type.applySuggested,
    ...useHistory(def, form.project_id, write, settler(physical.data)),
    values,
  };
}

export type BuilderCard = ReturnType<typeof useBuilderCard>;

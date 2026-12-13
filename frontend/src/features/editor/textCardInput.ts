import type { TextCardType, Widget } from '../../api/types';
import type { MessageKey } from '../../i18n';
import type { TextWidget } from '../dashboards/cardKind';
import { COLUMNS, HALF } from '../dashboards/units';
import type { TextCardUpdate } from './widgetList';

/** The limits of the contract (PROJECT_PLAN.md section 8): a text is up to 5000 characters, a heading up to 120 on one line. */
export const TEXT_MAX = 5000;
export const HEADING_MAX = 120;

/** What the text editor edits. Both texts are kept, so switching kind on a new card loses nothing. */
export interface TextForm {
  kind: TextCardType;
  text: string;
  heading: string;
  /** The tab it sits in; null on a dashboard without tabs. */
  tab_id: number | null;
  /** 1 to 24 board units. A heading spans the board. */
  width: number;
  /** 1 to 3 board rows; a heading is one row. */
  height: number;
}

export type TextProblem = 'empty' | 'too_long';

/** Characters as the server counts them, one for each code point. */
function lengthOf(value: string): number {
  return [...value].length;
}

export function emptyTextForm(kind: TextCardType, tabId: number | null): TextForm {
  return { kind, text: '', heading: '', tab_id: tabId, width: HALF, height: 2 };
}

export function textFormOf(widget: TextWidget): TextForm {
  const heading = widget.chart_type === 'heading';
  return {
    kind: widget.chart_type,
    text: heading ? '' : (widget.body ?? ''),
    heading: heading ? (widget.body ?? '') : '',
    tab_id: widget.tab_id,
    width: widget.width,
    height: widget.height,
  };
}

/** A heading is one line, so a pasted new line becomes a space. */
export function normalizeHeading(value: string): string {
  return value.replace(/\r?\n/g, ' ');
}

/** The stored text: a text as written, a heading without the spaces around it. */
function bodyOf(form: TextForm): string {
  return form.kind === 'text' ? form.text : form.heading.trim();
}

export function validateText(form: TextForm): TextProblem | null {
  const body = form.kind === 'text' ? form.text : form.heading;
  if (body.trim() === '') {
    return 'empty';
  }
  return lengthOf(body) > (form.kind === 'text' ? TEXT_MAX : HEADING_MAX) ? 'too_long' : null;
}

/** How many characters of the limit the text uses, for the foot line. */
export function usedLength(form: TextForm): number {
  return lengthOf(form.kind === 'text' ? form.text : form.heading);
}

export function limitOf(kind: TextCardType): number {
  return kind === 'text' ? TEXT_MAX : HEADING_MAX;
}

function fields(form: TextForm, position: number): TextCardUpdate {
  const heading = form.kind === 'heading';
  return {
    title: '',
    chart_type: form.kind,
    sql_query: '',
    body: bodyOf(form),
    visual_config: { x: null, y: [] },
    position,
    // A heading spans the board in a row of its own; it has no size to choose.
    width: heading ? COLUMNS : form.width,
    height: heading ? 1 : form.height,
    tab_id: form.tab_id,
  };
}

/** POST /admin/widgets: the card goes at `position`, after the last card of its tab. */
export function toNewTextCard(dashboardId: number, form: TextForm, position: number): TextCardUpdate & { dashboard_id: number } {
  return { dashboard_id: dashboardId, ...fields(form, position) };
}

/** PUT /admin/widgets/:id. A card that changes tab goes to the end of the new one, at `endOfTab`. */
export function toTextCardUpdate(widget: Pick<Widget, 'tab_id' | 'position'>, form: TextForm, endOfTab: number): TextCardUpdate {
  return fields(form, form.tab_id === widget.tab_id ? widget.position : endOfTab);
}

export interface TextEditorStatus {
  note: MessageKey;
  /** The note turns warn when it names a limit that was passed. */
  noteWarn: boolean;
  saveDisabled: boolean;
  /** Save is the one primary action only when there is a change to save. */
  primary: boolean;
}

/** Save is never blocked without saying why (DESIGN.md, Card editor): it is off only for an empty or too long text. */
export function textEditorStatus(form: TextForm, dirty: boolean): TextEditorStatus {
  const problem = validateText(form);
  if (problem === 'empty') {
    const note = form.kind === 'text' ? 'text_editor.note_empty_text' : 'text_editor.note_empty_heading';
    return { note, noteWarn: false, saveDisabled: true, primary: false };
  }
  if (problem === 'too_long') {
    return { note: 'text_editor.note_too_long', noteWarn: true, saveDisabled: true, primary: false };
  }
  return { note: dirty ? 'editor.note_dirty' : 'editor.note_saved', noteWarn: false, saveDisabled: false, primary: dirty };
}

import type { MessageKey } from '../../i18n';
import { exprRule, isDateText, isNumberText, likeValueRule, nameRule, textLength, valueRule } from './validateText';

/** The kind of text a field holds, which decides the rules the contract applies to it. */
export type TextKind = 'name' | 'value' | 'like' | 'expr';

const RULES: Record<TextKind, (text: string) => ReturnType<typeof nameRule>> = {
  name: nameRule,
  value: valueRule,
  like: likeValueRule,
  expr: exprRule,
};

const TOO_LONG: Record<TextKind, MessageKey> = {
  name: 'builder.err.name_long',
  value: 'builder.err.value_long',
  like: 'builder.err.value_long',
  expr: 'builder.err.expr_long',
};

const BAD_CHARS: Record<TextKind, MessageKey> = {
  name: 'builder.err.name_chars',
  value: 'builder.err.value_chars',
  like: 'builder.err.like_chars',
  expr: 'builder.err.expr_chars',
};

/** The sentence for what is wrong with a typed text, or null when the server would take it. */
export function textProblem(kind: TextKind, text: string): MessageKey | null {
  const rule = RULES[kind](text);
  if (rule === null) {
    return null;
  }
  if (rule === 'bad_length') {
    return textLength(text) === 0 ? 'builder.err.required' : TOO_LONG[kind];
  }
  return BAD_CHARS[kind];
}

export function numberProblem(text: string): MessageKey | null {
  if (text === '') {
    return 'builder.err.required';
  }
  return isNumberText(text) ? null : 'builder.err.not_number';
}

export function dateProblem(text: string): MessageKey | null {
  if (text === '') {
    return 'builder.err.required';
  }
  return isDateText(text) ? null : 'builder.err.not_date';
}

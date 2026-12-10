// The editor and the builder are shared by cards and saved questions. Where their words differ, this is the one
// table: a screen asks for a card's sentence and gets the question's while a question is being written.

import { createContext, useCallback, useContext } from 'react';

import { t, type MessageKey } from '../../i18n';

export type Subject = 'card' | 'question';

const QUESTION: Partial<Record<MessageKey, MessageKey>> = {
  'widgets.name': 'question.name',
  'widgets.save': 'question.save',
  'widgets.new_title': 'question.new_title',
  'editor.settings': 'question.settings',
  'editor.source_tabs': 'question.source_tabs',
  'editor.sql_tab': 'question.sql_tab',
  'editor.card_not_run': 'question.card_not_run',
  'editor.filter_values_hint': 'question.filter_values_hint',
  'editor.note_blank': 'question.note_blank',
  'editor.note_saved': 'question.note_saved',
  'editor.note_not_run': 'question.note_not_run',
  'editor.click_label': 'question.click_label',
  'build.note_blank_title': 'question.note_blank_title',
  'build.card_failed': 'question.run_failed',
  'builder.card_no_table': 'question.card_no_table',
  'widget.forbidden': 'question.forbidden',
  'builder.card_not_run': 'question.chart_not_run',
  'builder.note_blank': 'question.builder_note_blank',
  'builder.source_filter': 'question.source_filter',
  'builder.filter_of_dashboard': 'question.filter_of',
  'builder.missing_filter': 'question.missing_filter',
  'builder.no_summary': 'question.no_summary',
  'builder.detach_title': 'question.detach_title',
  'builder.detach_warning': 'question.detach_warning',
  'editor.tab_card': 'question.tab_chart',
  'editor.rows_hint_no_column': 'question.rows_hint_no_column',
  'editor.rows_empty': 'question.rows_empty',
  'filters.empty': 'question.filters_empty',
  'filters.title': 'question.filters_list',
  'filters.list': 'question.filters_list',
  'widget.render_failed': 'question.render_failed',
  'chart.missing_column': 'question.missing_column',
  'filters.name_taken': 'question.filter_name_taken',
  'filters.values_sql_hint': 'question.values_sql_hint',
  'filters.name_hint': 'question.filter_name_hint',
  'filters.range_invalid': 'question.range_invalid',
  'filters.values_sum_one': 'question.values_sum_one',
  'filters.values_sum_two': 'question.values_sum_two',
  'filters.values_col_sent': 'question.values_col_sent',
  'filters.values_col_both': 'question.values_col_both',
  'valuelist.gone_after': 'question.value_gone_after',
  'valuelist.chosen_empty': 'question.value_chosen_empty',
  'valuelist.empty_viewer': 'question.value_empty_viewer',
  'valuelist.empty_admin': 'question.value_empty_admin',
  'valuelist.failed_keep': 'question.value_failed_keep',
  'valuelist.failed_none': 'question.value_failed_none',
  'valuelist.no_match_labelled': 'question.value_no_match_labelled',
};

export const SubjectContext = createContext<Subject>('card');

export function useSubject(): Subject {
  return useContext(SubjectContext);
}

export function subjectKey(subject: Subject, key: MessageKey): MessageKey {
  return subject === 'question' ? (QUESTION[key] ?? key) : key;
}

/** `t` for the words that differ between a card and a question. */
export function useSubjectText(): (key: MessageKey) => string {
  const subject = useSubject();
  return useCallback((key: MessageKey) => t(subjectKey(subject, key)), [subject]);
}

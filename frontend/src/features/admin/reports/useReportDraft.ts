import { useState } from 'react';

import type { DashboardView, ReportDetail } from '../../../api/types';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { formatSpan } from '../../dashboards/period';
import type { Reach } from '../../mail/recipients';
import { todayIn } from '../../mail/relativeDates';
import type { DashboardPlace } from '../alerts/cardIndex';
import { includedCards, nameOf, type ReportDraft } from './reportDraft';
import { sentenceOf } from './reportWords';
import { dayName, nextSends, zoneDay } from './schedule';

/** The editor's fields; choosing another dashboard drops what belonged to the first. */
export function useReportDraft(initial: ReportDraft) {
  const [draft, setDraft] = useState(initial);
  return {
    draft,
    patch: (change: Partial<ReportDraft>) => setDraft((current) => ({ ...current, ...change })),
    // Filters and cards belong to their dashboard, so values from another one mean nothing here.
    chooseDashboard: (dashboardId: number) => setDraft((current) => ({ ...current, dashboardId, filters: {}, hidden: [] })),
  };
}

/** Who must be able to see what the report sends: its dashboard's folder, and each included card's project. */
export function reachOf(draft: ReportDraft, view: DashboardView | undefined, places: readonly DashboardPlace[]): Reach | null {
  const place = places.find((item) => item.dashboard.id === view?.id);
  if (view === undefined || place === undefined) {
    return null;
  }
  const projectIds = [...new Set(includedCards(view, draft.hidden).map((card) => card.project_id))];
  return { folderId: view.folder_id, folderName: place.folder.name, homeProjectId: place.project.id, projectIds };
}

export function editorTitle(saved: ReportDetail | null, draft: ReportDraft, view: DashboardView | undefined): string {
  if (saved !== null) {
    return nameOf(draft, view);
  }
  return view === undefined ? t('report.new') : fill(t('report.title_new'), { name: view.title });
}

/** The sentence under the title, re-fitted at every change; a recipient who stopped the report is not counted. */
export function draftSentence(draft: ReportDraft, view: DashboardView | undefined, saved: ReportDetail | null) {
  const left = new Set(saved?.recipients.filter((person) => person.left).map((person) => person.user_id));
  const people = draft.recipients.filter((id) => !left.has(id)).length;
  return sentenceOf({ ...draft, month_day: draft.monthDay, people }, view);
}

/** The next send, as the period's note needs it: its day, and "الأحد 13 ديسمبر". */
export function nextSendOf(draft: ReportDraft, now: Date, offset: string): { day: Date; words: string } | null {
  const first = nextSends({ ...draft, month_day: draft.monthDay }, now, offset, 1)[0];
  if (first === undefined) {
    return null;
  }
  const day = zoneDay(first, offset);
  const date = todayIn(offset, first);
  return { day, words: `${dayName(day.getDay())} ${formatSpan(date, date)}` };
}

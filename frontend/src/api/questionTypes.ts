// Saved questions ("الأسئلة المحفوظة" in PROJECT_PLAN.md section 8). Change the plan first, then this file.

import type { BuilderDef } from './builder';
import type { ChartType, DashboardFilter, VisualConfig } from './types';

/** On a card of `GET /dashboards/:id`: the saved question it shows. */
export interface CardQuestion {
  id: number;
  /** The reader sees the question's folder, so may open its page. */
  open: boolean;
}

/** GET /questions: the saved questions of the folders the user sees, by title. */
export interface QuestionSummary {
  id: number;
  folder_id: number;
  title: string;
  chart_type: ChartType;
  project_id: number;
  /** "2026-12-09 10:00:00", as the server stores it. */
  updated_at: string;
  /** Every dashboard that shows it, the user's to see or not, those in the trash too. */
  dashboard_count: number;
}

/** What an admin set up that keeps a builder from changing a question. */
export type QuestionLock = 'public_link' | 'alerts';

export interface QuestionDashboard {
  id: number;
  folder_id: number;
  title: string;
}

/** GET /questions/:id, and the reply of POST and PUT /admin/questions. */
export interface Question {
  id: number;
  folder_id: number;
  title: string;
  chart_type: ChartType;
  project_id: number;
  /** Sent to the admin, and to whoever builds in its folder and uses its database; left out for anyone else. */
  sql_query?: string;
  rows_sql?: string | null;
  /** For admins and those who build in its folder: the question builder's definition, or null for SQL. */
  builder?: BuilderDef | null;
  visual_config: VisualConfig;
  filters: DashboardFilter[];
  /** The user builds in its folder: an admin always. */
  can_build: boolean;
  /** Keeps a builder from changing it. Null for an admin and for whoever does not build. */
  lock: QuestionLock | null;
  /** The dashboards showing it that the user sees, by title. */
  dashboards: QuestionDashboard[];
  /** How many others show it. */
  hidden_dashboards: number;
  /** Dashboards showing it that are in the trash: counted, never named, and in neither field above. */
  trashed_dashboards: number;
}

/** The body of POST and PUT /admin/questions. */
export interface QuestionBody {
  folder_id: number;
  title: string;
  chart_type: ChartType;
  project_id: number;
  sql_query: string;
  builder: BuilderDef | null;
  rows_sql: string | null;
  visual_config: VisualConfig;
  filters: DashboardFilter[];
}

/** PUT /admin/widgets/:id of a card that places a saved question: its place and nothing else. */
export interface CardPlace {
  question_id: number;
  tab_id: number | null;
  position: number;
  width: number;
  height: number;
}

/** POST /admin/widgets, the shape that puts a saved question on a dashboard. */
export interface NewCardPlace extends CardPlace {
  dashboard_id: number;
}

import type { DashboardFilter, DashboardView, FilterValues, Me, User } from '../../../api/types';
import { GoneFiltersNotice } from '../../mail/GoneFiltersNotice';
import type { Reach } from '../../mail/recipients';
import { todayIn } from '../../mail/relativeDates';
import type { AlertDraft, CardRef } from './alertDraft';
import { CardGroup } from './CardGroup';
import type { DashboardPlace } from './cardIndex';
import { ConditionGroup } from './ConditionGroup';
import { FiltersGroup } from './FiltersGroup';
import { RecipientsGroup } from './RecipientsGroup';
import { ScheduleGroup } from './ScheduleGroup';

interface EditorSettingsProps {
  draft: AlertDraft;
  card: CardRef | null;
  dashboards: readonly DashboardPlace[];
  views: ReadonlyMap<number, DashboardView>;
  dashboardId: number | null;
  view: DashboardView | undefined;
  defs: readonly DashboardFilter[];
  fixedCard: boolean;
  users: readonly User[];
  me: Me;
  reach: Reach | null;
  now: Date;
  offset: string;
  onDashboard: (id: number) => void;
  onCard: (id: number) => void;
  onName: (name: string) => void;
  onPatch: (patch: Partial<AlertDraft>) => void;
  onFilters: (filters: FilterValues) => void;
}

/** The settings card: the card, the condition, the filter values, the schedule and the recipients. */
export function EditorSettings(props: EditorSettingsProps) {
  const { draft, card, onPatch } = props;
  return (
    <>
      {props.view !== undefined && <GoneFiltersNotice filters={props.view.filters} values={draft.filters} />}
      <CardGroup
        dashboards={props.dashboards}
        views={props.views}
        dashboardId={props.dashboardId}
        view={props.view}
        cardId={card?.id ?? null}
        fixed={props.fixedCard}
        name={draft.name}
        onDashboard={props.onDashboard}
        onCard={props.onCard}
        onName={props.onName}
      />
      <ConditionGroup card={card} draft={draft} onChange={onPatch} />
      <FiltersGroup filters={props.defs} draft={draft} today={todayIn(props.offset, props.now)} onChange={props.onFilters} />
      <ScheduleGroup draft={draft} now={props.now} offset={props.offset} onChange={onPatch} />
      <RecipientsGroup users={props.users} me={props.me} reach={props.reach} selected={draft.recipients} onChange={(recipients) => onPatch({ recipients })} />
    </>
  );
}

import { useId, type ReactNode } from 'react';

import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { quoted } from '../roles/sentence';
import { RowNote } from '../RowNote';
import type { Decision, FieldState, Mode, Role, Settings } from './api';
import { ChosenColumns } from './ChosenColumns';
import { allowsSql, missing } from './decisions';
import { Tick } from './Tick';

interface OptionProps {
  group: string;
  title: string;
  /** What it lets the role do and what it does not. */
  text: string;
  /** Marks what is saved for the role. */
  note: string | undefined;
  checked: boolean;
  wanted: boolean;
  onChoose: () => void;
  /** What this one still asks, once it is chosen. */
  children?: ReactNode;
}

function Option({ group, title, text, note, checked, wanted, onChoose, children }: OptionProps) {
  const id = useId();
  return (
    <div className={`rounded-md transition-colors duration-150 ease-standard ${checked ? 'bg-panel-2' : 'hover:bg-panel-2'}`}>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 px-3 py-2.5">
        <input
          type="radio" name={group} checked={checked} data-wanted={wanted || undefined} onChange={onChoose}
          aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`} className="mt-0.75 size-4.5 shrink-0 accent-accent"
        />
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-control font-medium">
            <span id={`${id}-title`}>{title}</span>
            {note !== undefined && <RowNote>{note}</RowNote>}
          </span>
          <span id={`${id}-text`} className="block max-w-[88ch] text-label text-ink-2 text-pretty">{text}</span>
        </span>
      </label>
      {checked && children !== undefined && <div className="px-3 pb-3 phone:ps-10.5">{children}</div>}
    </div>
  );
}

/** Seeing everything takes in what is added later, which is agreed to on its own, and then may take in SQL. */
function FullAccess({ state, role, decision, onChange }: { state: FieldState; role: Role; decision: Decision; onChange: (decision: Decision) => void }) {
  const all: Decision = { role_id: role.id, mode: 'all' };
  const agreed = decision.builder_only !== undefined;
  return (
    <>
      {/* A role that already sees everything agreed to it when that was saved. */}
      {!(state === 'protected' && role.mode === 'all') && (
        <Tick checked={agreed} wanted={!agreed} onChange={(on) => onChange(on ? { ...all, builder_only: true } : all)}>
          {t('fieldRoles.future')}
        </Tick>
      )}
      {agreed && allowsSql(state, role) && (
        <Tick checked={decision.builder_only === false} onChange={(on) => onChange({ ...all, builder_only: !on })}>
          {t('fieldRoles.sql')}
        </Tick>
      )}
      <p className="text-label text-muted text-pretty">{t('fieldRoles.assistant')}</p>
    </>
  );
}

/** What is saved for a role, as a choice. Its columns are read on their own. */
function savedChoice(role: Role): Decision {
  return { role_id: role.id, mode: role.mode, ...(typeof role.builder_only === 'boolean' && { builder_only: role.builder_only }) };
}

const MODES = ['all', 'selected', 'none'] as const satisfies readonly Mode[];

interface RoleChoiceProps {
  projectId: number;
  settings: Settings;
  role: Role;
  decision: Decision | undefined;
  onChange: (decision: Decision) => void;
  /** The role stays as it is saved. */
  onKeep: () => void;
}

/** The three things a role may see of the database, each with what it means. */
export function RoleChoice({ projectId, settings, role, decision, onChange, onKeep }: RoleChoiceProps) {
  const { state } = settings;
  const group = useId();
  // While protected, a role that is not changed stands on what is saved. Turning protection on, or opening again, asks for each.
  const current = decision ?? (state === 'protected' ? savedChoice(role) : undefined);
  const left = missing(state, role, decision);
  const more = {
    all: current && <FullAccess state={state} role={role} decision={current} onChange={onChange} />,
    selected: <ChosenColumns projectId={projectId} settings={settings} role={role} decision={decision} wanted={left === 'columns'} onChange={onChange} />,
    none: undefined,
  };
  return (
    <fieldset className="mx-2 mb-3 min-w-0 rounded-md max-phone:mx-1">
      <legend className="px-3 pb-1 text-control text-ink-2">{fill(t('fieldRoles.question'), { name: quoted(role.name) })}</legend>
      <div className="grid gap-1">
        {MODES.map((mode, index) => (
          <Option
            key={mode} group={group} title={t(`fieldRoles.${mode}`)} text={t(`fieldRoles.${mode}_text`)}
            note={mode === role.mode ? t(state === 'suspended' ? 'fieldRoles.note_saved' : 'fieldRoles.note_now') : undefined}
            checked={current?.mode === mode} wanted={left === 'choice' && index === 0}
            onChoose={() => state === 'protected' && mode === role.mode ? onKeep() : onChange({ role_id: role.id, mode })}
          >
            {more[mode]}
          </Option>
        ))}
      </div>
    </fieldset>
  );
}

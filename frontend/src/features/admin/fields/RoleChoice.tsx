import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import { Skeleton } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { readSettings, type Decision, type Role, type Settings, type TableInput } from './api';
import { allowsSql, verifiedTables } from './decisions';
import { FieldPicker } from './FieldPicker';

type Props = {
  projectId: number;
  settings: Settings;
  role: Role;
  decision?: Decision;
  onChange: (decision: Decision) => void;
};

const option = 'flex min-h-11 cursor-pointer items-center gap-2 py-2';
const action = 'min-h-11 min-w-11 max-w-full rounded-md border border-seam-strong px-3 py-2 font-medium hover:bg-panel-2';

function ColumnEditor({ projectId, settings, role, decision, onChange }: Props) {
  const current = decision?.tables;
  const needsSaved = role.mode === 'selected' && !current;
  const [tables, setTables] = useState<TableInput[] | null>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!needsSaved) return;
    const controller = new AbortController();
    const { signal } = controller;
    void readSettings(projectId, role.id, signal).then(detail => {
      if (!signal.aborted) setTables(verifiedTables(settings, role, detail));
    }).catch(() => {
      if (!signal.aborted) setTables(null);
    });
    return () => controller.abort();
  }, [projectId, role, settings, attempt, needsSaved]);

  if (needsSaved && tables === undefined) return <Skeleton lines={2} />;
  if (needsSaved && !tables) return (
    <div role="alert" className="grid gap-3 justify-items-start">
      <p>{t('fieldRoles.failed')}</p>
      <button type="button" className={action} onClick={() => {
        setTables(undefined);
        setAttempt(value => value + 1);
      }}>{t('action.retry')}</button>
    </div>
  );
  return (
    <>
      {needsSaved && tables && <button type="button" className={action} onClick={() =>
        onChange({ role_id: role.id, mode: 'selected', builder_only: true, tables })}>
        {t('fieldRoles.keep')}
      </button>}
      <FieldPicker projectId={projectId} value={current ?? tables ?? []} onChange={next =>
        onChange({ role_id: role.id, mode: 'selected', builder_only: true, tables: next })} />
    </>
  );
}

function Columns(props: Props) {
  const [show, setShow] = useState(false);
  const warning = useRef<HTMLParagraphElement>(null);
  const description = useId();
  useLayoutEffect(() => {
    const note = warning.current;
    if (!show || !note) return;
    // The sticky workspace header wraps to two rows on narrow screens.
    const header = note.closest('main')?.parentElement?.querySelector(':scope > header');
    if (!header || getComputedStyle(header).position !== 'sticky') return;
    note.style.scrollMarginBlockStart = `${String(header.getBoundingClientRect().height)}px`;
    note.scrollIntoView({ block: 'start', inline: 'nearest' });
  }, [show]);
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      <p id={description} ref={warning} className="pt-3"><strong>{t('fieldRoles.exposure')}</strong>{' '}
        {t('fieldRoles.read')}
      </p>
      <button type="button" className={`${action} justify-self-start text-accent-text`}
        aria-describedby={description} aria-expanded={show} onClick={() => setShow(!show)}>
        {t(show ? 'fieldRoles.hide' : 'fieldRoles.pick')}
      </button>
      {show && <ColumnEditor {...props} />}
    </div>
  );
}

export function RoleChoice(props: Props) {
  const { role, decision, settings, onChange } = props;
  const name = useId();
  const all: Decision = { role_id: role.id, mode: 'all' };
  return (
    <fieldset className="min-w-0 px-5 pb-5 max-phone:px-4 max-phone:pb-4">
      <legend className="font-semibold">{t('fieldRoles.task')} <bdi>{role.name}</bdi></legend>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {(['none', 'selected', 'all'] as const).map(mode => (
          <label key={mode} className={option}>
            <input className="size-5 shrink-0 accent-accent" type="radio" name={name}
              checked={decision?.mode === mode} onChange={() => onChange({ role_id: role.id, mode })} />
            {t(`fieldRoles.${mode}`)}
          </label>
        ))}
      </div>
      {decision?.mode === 'selected' && <Columns {...props} />}
      {decision?.mode === 'all' && (
        <>
          <p>{t('fieldRoles.write')}</p>
          <label className={option}>
            <input type="checkbox" className="size-5 shrink-0 accent-accent"
              checked={decision.builder_only !== undefined}
              onChange={event => onChange(event.target.checked ? { ...all, builder_only: true } : all)} />
            {t('fieldRoles.future')}
          </label>
          {decision.builder_only !== undefined && allowsSql(settings.state, role) && (
            <label className={option}>
              <input type="checkbox" className="size-5 shrink-0 accent-accent"
                checked={decision.builder_only === false}
                onChange={event => onChange({ ...all, builder_only: !event.target.checked })} />
              {t('fieldRoles.sql')}
            </label>
          )}
        </>
      )}
    </fieldset>
  );
}

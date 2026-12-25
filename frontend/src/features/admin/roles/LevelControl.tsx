import type { KeyboardEvent } from 'react';

import { Icon, type IconName } from '../../../components/icons';
import { t, type MessageKey } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { nextTabIndex } from '../../dashboards/tabs';
import type { Access, Level } from './grants';
import { quoted } from './sentence';

const WORDS: Record<Access, { label: MessageKey; icon: IconName | null }> = {
  no: { label: 'roles.level.no', icon: null },
  view: { label: 'roles.level.view', icon: 'eye' },
  build: { label: 'roles.level.build', icon: 'build' },
};

const OPTION =
  'inline-flex min-h-option items-center justify-center gap-1.25 whitespace-nowrap rounded-sm text-label text-muted transition-colors duration-150 ease-standard hover:text-ink aria-checked:font-medium @max-[480px]:min-h-11';

function checkedClass(value: Access, inherited: boolean): string {
  if (inherited) {
    return 'aria-checked:text-ink-2 aria-checked:shadow-[inset_0_0_0_1px_var(--color-seam)]';
  }
  return value === 'build'
    ? 'aria-checked:bg-accent-wash aria-checked:text-accent-text aria-checked:shadow-[inset_0_0_0_1px_var(--color-accent)]'
    : 'aria-checked:bg-panel-2 aria-checked:text-ink aria-checked:shadow-[inset_0_0_0_1px_var(--color-seam-strong)]';
}

/** Built from above: nothing to choose here, only to read. */
function GivenBuild({ from }: { from: string }) {
  return (
    <span
      role="img"
      aria-label={fill(t('roles.level.build_from'), { name: quoted(from) })}
      title={fill(t('roles.level.from'), { name: quoted(from) })}
      className="ms-33 inline-flex min-h-option w-20 items-center justify-center gap-1.25 rounded-sm bg-accent-wash text-label text-accent-text @max-[480px]:ms-0 @max-[480px]:min-h-11 @max-[480px]:w-16.5"
    >
      <Icon name="build" size={14} />
      {t('roles.level.build')}
    </span>
  );
}

interface LevelControlProps {
  name: string;
  own: Level | undefined;
  above: Access;
  /** The folder above that gives `above`, when one does. */
  from: string | null;
  onChange: (value: Access) => void;
}

/** "لا | يشاهد | يبني". Under a view the "no" goes, since a view from above cannot be lowered here. */
export function LevelControl({ name, own, above, from, onChange }: LevelControlProps) {
  if (above === 'build') {
    return <GivenBuild from={from ?? ''} />;
  }
  const under = above === 'view';
  const options: readonly Access[] = under ? ['view', 'build'] : ['no', 'view', 'build'];
  const value: Access = own === 'build' ? 'build' : under || own === 'view' ? 'view' : 'no';

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    const key = event.key === 'ArrowDown' ? (rtl ? 'ArrowLeft' : 'ArrowRight') : event.key === 'ArrowUp' ? (rtl ? 'ArrowRight' : 'ArrowLeft') : event.key;
    const next = nextTabIndex(key, options.indexOf(value), options.length, rtl);
    const option = next === null ? undefined : options[next];
    if (next !== null && option !== undefined) {
      event.preventDefault();
      onChange(option);
      event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
    }
  }

  return (
    <div
      role="radiogroup"
      aria-label={name}
      title={under && from !== null ? fill(t('roles.level.view_from'), { name: quoted(from) }) : undefined}
      onKeyDown={onKeyDown}
      className={`grid w-max gap-0.5 @max-[360px]:w-full @max-[220px]:grid-cols-1 rounded-md border border-seam bg-bg p-0.5 ${under ? 'ms-12.5 grid-cols-[80px_80px] @max-[480px]:ms-0 @max-[480px]:grid-cols-[62px_66px] @max-[360px]:grid-cols-2' : 'grid-cols-[48px_80px_80px] @max-[480px]:grid-cols-[44px_62px_66px] @max-[360px]:grid-cols-3'}`}
    >
      {options.map((option) => {
        const checked = option === value;
        const inherited = under && option === 'view';
        const { icon, label } = WORDS[option];
        return (
          <button key={option} type="button" role="radio" aria-checked={checked} tabIndex={checked ? 0 : -1} onClick={() => onChange(option)} className={`${OPTION} ${checkedClass(option, inherited)}`}>
            {checked && icon !== null && !inherited && <Icon name={icon} size={14} />}
            {t(label)}
          </button>
        );
      })}
    </div>
  );
}

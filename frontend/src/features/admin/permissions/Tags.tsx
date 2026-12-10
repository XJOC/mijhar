import type { ReactNode } from 'react';

import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';
import type { Access } from '../roles/grants';

const TAG = 'inline-flex h-5.5 items-center gap-1.25 whitespace-nowrap rounded-sm border px-2 text-label-small';

/** Where a grant comes from is a shape and a word, never colour alone: filled for the role, outlined with a plus for an addition. */
export function RoleTag() {
  return (
    <span className={`${TAG} border-seam bg-panel-2 text-ink-2`}>
      <Icon name="badge" size={12} />
      {t('person.from_role')}
    </span>
  );
}

export function ExtraTag() {
  return (
    <span className={`${TAG} border-seam-strong text-ink`}>
      <Icon name="plus" size={12} />
      {t('person.extra')}
    </span>
  );
}

export function LevelWord({ level }: { level: Access }) {
  if (level === 'no') {
    return <span className="whitespace-nowrap text-label text-muted">{t('roles.level.name_only')}</span>;
  }
  const build = level === 'build';
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-label ${build ? 'font-medium text-accent-text' : 'text-ink-2'}`}>
      <Icon name={build ? 'build' : 'eye'} size={14} className={build ? '' : 'text-muted'} />
      {t(build ? 'roles.level.build' : 'roles.level.view')}
    </span>
  );
}

/** A small action on a row, such as "إزالة" or "زده". */
export function RowAction({ label, disabled, onClick, children }: { label?: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className="min-h-7 whitespace-nowrap rounded-sm px-2 text-label text-ink-2 hover:bg-panel-2 hover:text-ink disabled:opacity-60 max-phone:min-h-10">
      {children}
    </button>
  );
}

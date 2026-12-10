import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';
import type { Level } from './grants';

/** "يبني" or "يشاهد", as a word with its mark, where a level is read and not chosen. */
export function LevelWord({ level }: { level: Level }) {
  const build = level === 'build';
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-label ${build ? 'font-medium text-accent-text' : 'text-ink-2'}`}>
      <Icon name={build ? 'build' : 'eye'} size={14} className={build ? '' : 'text-muted'} />
      {t(build ? 'roles.level.build' : 'roles.level.view')}
    </span>
  );
}

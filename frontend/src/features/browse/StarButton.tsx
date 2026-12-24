import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { useToggleFavorite } from './useFavorite';

const BASE =
  'grid size-tool shrink-0 place-items-center rounded-sm transition-colors duration-150 ease-standard hover:bg-panel-2 max-phone:-m-0.5 max-phone:size-11';

/**
 * The favourite toggle: a 26px icon button (44px on phones, without taking more room), filled in the
 * accent when on. The dashboard's title is part of its name, so a screen
 * reader hears which one it stars.
 */
export function StarButton({ id, title, favorite, className = '' }: { id: number; title: string; favorite: boolean; className?: string }) {
  const toggle = useToggleFavorite();
  const label = `${favorite ? t('favorite.remove') : t('favorite.add')}: ${title}`;
  return (
    <button
      type="button"
      aria-label={label}
      title={favorite ? t('favorite.remove') : t('favorite.add')}
      aria-pressed={favorite}
      onClick={() => toggle.mutate({ id, favorite: !favorite })}
      className={`${BASE} ${favorite ? 'text-accent-text' : 'text-muted hover:text-ink'} ${className}`}
    >
      <Icon name="star" size={16} fill={favorite ? 'currentColor' : 'none'} />
    </button>
  );
}

import { Link } from 'react-router';

import type { Me, WorkspaceTree } from '../../api/types';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import type { SectionId } from './pageLayout';
import { visibleSections } from './sections';

interface RailProps {
  user: Me;
  tree: WorkspaceTree | undefined;
  current: SectionId | null;
  /** The card editors drop the rail above 760px; the phone drawer still holds it. */
  bare: boolean;
}

// One 60px item per section (DESIGN.md, Navigation): a 20px line icon over a
// 12px label. The current one takes the raised panel and an accent-text icon.
const ITEM =
  'group flex w-15 flex-col items-center gap-0.75 rounded-md pt-2 pb-1.5 text-label-small leading-[1.3] text-ink-2 no-underline transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink aria-[current=page]:bg-panel-2 aria-[current=page]:font-medium aria-[current=page]:text-ink max-phone:min-h-14 max-phone:w-auto max-phone:flex-1';

/**
 * The four sections. Settings sits at the foot above 760px. On phones the
 * rail is the row of tiles at the top of the drawer.
 */
export function Rail({ user, tree, current, bare }: RailProps) {
  return (
    <nav
      aria-label={t('nav.sections')}
      className={`flex flex-col items-center gap-1 overflow-auto border-e border-seam bg-bg pt-2.5 pb-3 max-phone:flex-row max-phone:items-stretch max-phone:border-e-0 max-phone:border-b max-phone:px-2.5 max-phone:pt-0 max-phone:pb-2 ${bare ? 'phone:hidden' : ''}`}
    >
      {visibleSections(user, tree).map((section) => (
        <Link
          key={section.id}
          to={section.to}
          aria-current={section.id === current ? 'page' : undefined}
          className={`${ITEM} ${section.id === 'settings' ? 'phone:mt-auto' : ''}`}
        >
          <Icon name={section.icon} size={20} className="group-aria-[current=page]:text-accent-text" />
          {t(section.label)}
        </Link>
      ))}
    </nav>
  );
}

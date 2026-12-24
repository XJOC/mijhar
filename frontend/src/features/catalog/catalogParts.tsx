import { useEffect, useRef, type ReactNode } from 'react';

import type { Layout } from '../../api/types';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { MapHead } from '../browse/MapParts';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { catalogPath, type catalogAccess, type CatalogRoute } from './catalogRoute';

export type Access = NonNullable<ReturnType<typeof catalogAccess>>;
export type Scope = { route: CatalogRoute; access: Access };

// A form or a notice: a card on the ground, or a part of the one sheet under a hairline.
const PARTS: Record<Layout, string> = {
  spaced: 'rounded-sheet bg-panel p-5 max-phone:p-4',
  seamed: 'border-t border-seam pt-4.5',
};

export function Part({ className = '', children }: { className?: string; children: ReactNode }) {
  return <div className={`min-w-0 ${PARTS[useBoardLayout()]} ${className}`}>{children}</div>;
}

// The same for a list whose rows each hold a form or a comparison.
const ROWS: Record<Layout, string> = {
  spaced: 'rounded-sheet bg-panel [&>*]:p-5 max-phone:[&>*]:p-4',
  seamed: 'border-y border-seam [&>*]:py-5',
};

export function Rows({ children }: { children: ReactNode }) {
  return <div className={`min-w-0 divide-y divide-seam ${ROWS[useBoardLayout()]}`}>{children}</div>;
}

/** On a model its authors can no longer use. */
export function StoppedTag() {
  return (
    <span className="inline-flex h-5.5 shrink-0 items-center rounded-xs border border-down-line px-2 text-label-small text-down">
      {t('catalogHome.stopped')}
    </span>
  );
}

function DatabaseName({ name }: { name: string }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-control text-muted">
      <Icon name="database" size={16} />
      <span className="sr-only">{t('editor.database')}</span>
      <bdi className="min-w-0">{name}</bdi>
    </span>
  );
}

interface CatalogHeadProps extends Scope {
  /** What the page is about: a model, or the question a model is made of. Left out on the catalog itself. */
  name?: string;
  tag?: ReactNode;
  line?: string;
  /** What can be done from here. */
  children?: ReactNode;
}

/** The way here, the page's name with the database it reads, and what can be done. A press led here, so focus goes to the name. */
export function CatalogHead({ route, access, name, tag, line, children }: CatalogHeadProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const crumbs = [
    { label: t('nav.home'), to: '/' },
    { label: access.folder.name, to: `/folders/${String(route.folderId)}` },
  ];
  if (name !== undefined) crumbs.push({ label: t('catalogHome.title'), to: catalogPath(route, { metrics: route.metrics }) });
  return (
    <header className="min-w-0">
      <Breadcrumbs items={crumbs} />
      <div className="mt-2">
        <MapHead titleRef={heading} title={<bdi>{name ?? t('catalogHome.title')}</bdi>} line={line}
          tag={<>{tag}<DatabaseName name={access.database.name} /></>}>
          {children}
        </MapHead>
      </div>
    </header>
  );
}

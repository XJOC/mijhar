import { memo, type ReactNode } from 'react';

import type { WorkspaceDatabase } from '../../../api/types';
import { Icon, type IconName } from '../../../components/icons';
import { t } from '../../../i18n';
import type { FolderIndex } from './folderIndex';
import type { Grants } from './grants';
import { sentenceOf } from './sentence';

function Cell({ icon, tone = 'text-muted', children }: { icon: IconName; tone?: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2.25 bg-panel px-3.5 py-2.5 text-control leading-normal">
      <Icon name={icon} className={`mt-1 ${tone}`} />
      <p>{children}</p>
    </div>
  );
}

const nothing = (text: string) => <span className="text-muted">{text}</span>;

interface SentenceStripProps {
  index: FolderIndex;
  databases: readonly WorkspaceDatabase[];
  grants: Grants;
}

/** Views, builds, browses: one seamed strip, in the editor and on a person's screen. */
export const SentenceStrip = memo(function SentenceStrip({ index, databases, grants }: SentenceStripProps) {
  const { views, builds, browses } = sentenceOf(index, databases, grants);
  const blind = builds !== '' && browses === '';
  return (
    <div className="@container mt-3.5">
      <div aria-live="polite" className="grid grid-cols-3 gap-px overflow-hidden rounded-md border border-seam bg-seam @max-3xl:grid-cols-1">
        <Cell icon="eye">{views === '' ? nothing(t('roles.say.no_view')) : views}</Cell>
        <Cell icon="build" tone={builds === '' ? 'text-muted' : 'text-accent-text'}>
          {builds === '' ? nothing(t('roles.say.no_build')) : builds}
        </Cell>
        <Cell icon={blind ? 'warn' : 'table'} tone={blind ? 'text-warn' : 'text-muted'}>
          {browses !== '' ? browses : blind ? t('roles.say.blind') : nothing(t('roles.say.no_browse'))}
        </Cell>
      </div>
    </div>
  );
});

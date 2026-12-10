import type { ReactNode } from 'react';
import { Link } from 'react-router';

import type { LogCard } from '../../../api/queryLog';
import { buttonClass, IconButton } from '../../../components/Button';
import { Icon, type IconName } from '../../../components/icons';
import { t } from '../../../i18n';
import { useWorkspaceTree } from '../../workspace/useWorkspaceTree';
import type { Subject } from './logWords';

// The pieces a card's detail and a run's detail share.

export function DetailHead({ title, sub, onClose }: { title: string; sub: ReactNode; onClose: (() => void) | undefined }) {
  return (
    <div className="flex items-start gap-2">
      <div className="min-w-0 flex-1">
        <h2 className="text-title leading-[1.45] font-semibold break-words">{title}</h2>
        <p className="mt-0.5 text-label text-muted">{sub}</p>
      </div>
      {onClose !== undefined && (
        <IconButton label={t('querylog.close_details')} autoFocus onClick={onClose} className="-mt-1">
          <Icon name="close" />
        </IconButton>
      )}
    </div>
  );
}

export function Note({ icon, warn = false, children }: { icon: IconName; warn?: boolean; children: ReactNode }) {
  return (
    <p className="flex gap-2 text-label text-ink-2 text-pretty">
      <Icon name={icon} size={14} className={`mt-0.75 ${warn ? 'text-warn' : 'text-muted'}`} />
      <span>{children}</span>
    </p>
  );
}

/** The sentences of what went wrong, framed on the ground. */
export function ErrorBox({ children }: { children: ReactNode }) {
  return <div className="grid gap-2 rounded-md border border-seam bg-bg px-3 py-2.5 text-label text-ink-2 text-pretty">{children}</div>;
}

export function Meta({ rows }: { rows: readonly (readonly [label: string, value: ReactNode])[] }) {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.75 text-label">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted">{label}</dt>
          <dd className="min-w-0 text-end break-words text-ink-2">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

interface Action {
  to: string;
  label: string;
  primary?: boolean;
}

/** Where the trouble is fixed: the card's editor and its dashboard, or the editor or explorer of a database. */
export function DetailActions({ subject, databaseId }: { subject: Subject; databaseId: number }) {
  const tree = useWorkspaceTree();
  const id = String(databaseId);
  const card = (shown: LogCard): Action[] => [
    { to: `/cards/${String(shown.id)}/edit`, label: t('querylog.open_editor'), primary: true },
    { to: `/dashboards/${String(shown.dashboard_id)}?card=${String(shown.id)}`, label: t('querylog.open_dashboard') },
  ];
  const withoutCard = (): Action[] => {
    if (subject.source === 'explorer' || subject.source === 'export') {
      return [{ to: `/data/${id}`, label: t('querylog.open_explorer') }];
    }
    // A new card from nothing is the question builder, which reads MySQL alone.
    const builds = tree.data?.databases.find((database) => database.id === databaseId)?.kind === 'mysql';
    return subject.source === 'editor' && builds ? [{ to: `/editor/new?project=${id}`, label: t('querylog.open_blank_editor') }] : [];
  };
  const actions = subject.card === null ? withoutCard() : card(subject.card);
  if (actions.length === 0) {
    return null;
  }
  return (
    <div className="flex gap-2">
      {actions.map((action) => (
        <Link key={action.to} to={action.to} className={`${buttonClass(action.primary === true ? 'primary' : 'secondary')} flex-1 no-underline`}>
          {action.label}
        </Link>
      ))}
    </div>
  );
}

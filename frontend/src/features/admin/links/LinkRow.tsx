import { useRef } from 'react';
import { Link } from 'react-router';

import type { PublicLink } from '../../../api/types';
import { bodyCellClass } from '../../../components/tableStyles';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { frozenFilters } from '../../public/frozenFilters';
import { madeBy } from '../../public/linkMaker';
import { ageWords, clockWords, dayWords, isStale, parseServerTime, wasNeverOpened } from '../../public/linkTime';
import { RevokeConfirm } from '../../public/RevokeConfirm';
import { useRevoke } from '../../public/useRevoke';

/** One line of the fixed filters, each pair kept whole so a wrap never splits a name from its value. */
function Fixed({ link }: { link: PublicLink }) {
  const pairs = frozenFilters(link.filters, (name) => name);
  if (pairs.length === 0) {
    return <span className="text-muted">{t('links.no_filters')}</span>;
  }
  return pairs.map((pair, index) => (
    <span key={pair.label} className="whitespace-nowrap">
      {index > 0 && <span className="text-muted"> · </span>}
      <span className="text-muted">{pair.label}</span> {pair.value}
    </span>
  ));
}

/** When the link was last opened: its age, or that nobody has, and an amber dot with a sentence when it has gone stale. */
function Opened({ link, now }: { link: PublicLink; now: number }) {
  const stale = isStale(link, now);
  let text = t('share.row_never');
  if (link.last_opened_at !== null) {
    text = ageWords(parseServerTime(link.last_opened_at), now);
  } else if (wasNeverOpened(link, now)) {
    text = t('links.never_opened');
  }
  return (
    <>
      {text}
      {stale && (
        <span className="mt-0.5 flex items-center gap-1.5 text-label-small text-muted">
          <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-warn" />
          {t('links.stale')}
        </span>
      )}
    </>
  );
}

/** A dashboard in a project itself has one name to show, not the same one twice. */
function placeOf({ project_name: project, folder_name: folder }: PublicLink): string {
  return project === folder ? folder : fill(t('links.path'), { project, folder });
}

interface LinkRowProps {
  link: PublicLink;
  now: number;
  onRevoked: () => void;
}

const REVOKE_BUTTON =
  'inline-flex h-control items-center whitespace-nowrap rounded-sm px-2.5 text-control font-medium text-down transition-colors duration-150 ease-standard hover:bg-down-wash max-phone:h-10';

/**
 * One link as a table row, with its confirmation as a full-width row under it.
 * It has no copy or open action: the server keeps a hash, so the address cannot
 * be read back after the moment the link was made.
 */
export function LinkRow({ link, now, onRevoked }: LinkRowProps) {
  const revoke = useRevoke(link.id, onRevoked);
  const button = useRef<HTMLButtonElement>(null);
  const created = parseServerTime(link.created_at);
  const day = dayWords(created, now);
  const undo = () => {
    revoke.undo();
    button.current?.focus();
  };
  const cell = `${bodyCellClass} align-top max-phone:hidden`;
  const row = `transition-opacity duration-160 ease-standard motion-reduce:transition-none ${revoke.leaving ? 'opacity-0' : ''} ${revoke.asking ? 'bg-panel-2' : 'hover:bg-panel-2'}`;
  return (
    <>
      <tr className={row}>
        <td className={`${bodyCellClass} align-top`}>
          <Link to={`/dashboards/${String(link.dashboard_id)}`} className="font-semibold text-ink no-underline hover:text-accent-text">
            {link.dashboard_title}
          </Link>
          <span className="block text-label text-muted">{placeOf(link)}</span>
          <span className="mt-1 hidden text-label text-ink-2 max-phone:block">
            <Fixed link={link} />
          </span>
          <span className="mt-1 hidden text-label text-muted max-phone:block">
            {madeBy(link)} · {day} · <Opened link={link} now={now} />
          </span>
        </td>
        <td className={`${cell} text-label text-ink-2`}>
          <Fixed link={link} />
        </td>
        <td className={`${cell} whitespace-nowrap`}>{madeBy(link)}</td>
        <td className={`${cell} whitespace-nowrap`}>
          {day} <span className="font-figure text-figure-small">{clockWords(created)}</span>
          <span className="block text-label text-muted">{ageWords(created, now)}</span>
        </td>
        <td className={`${cell} text-label`}>
          <Opened link={link} now={now} />
        </td>
        <td className={`${bodyCellClass} text-end align-top`}>
          <button
            ref={button}
            type="button"
            aria-expanded={revoke.asking}
            aria-label={fill(t('share.revoke_label'), { name: madeBy(link), date: day })}
            onClick={revoke.ask}
            className={REVOKE_BUTTON}
          >
            {t('share.revoke')}
          </button>
        </td>
      </tr>
      {revoke.asking && (
        <tr className="bg-panel-2">
          <td colSpan={6} className={`${bodyCellClass} pt-0`}>
            <RevokeConfirm pending={revoke.pending} failed={revoke.failed} onConfirm={revoke.confirm} onUndo={undo} />
          </td>
        </tr>
      )}
    </>
  );
}

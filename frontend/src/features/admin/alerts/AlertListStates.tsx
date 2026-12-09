import { Link } from 'react-router';

import { canRetry } from '../../../api/errors';
import { Button, buttonClass } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { t, type MessageKey } from '../../../i18n';
import { StateNote } from '../../mail/StateNote';
import type { ListFilter } from './alertOrder';

export function ListError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <StateNote alert title={t('alert.list_error')} glyph={<Icon name="warn" className="text-down" />} actions={canRetry(error) ? <Button onClick={onRetry}>{t('action.retry')}</Button> : null}>
      <p>{t('alert.list_error_text')}</p>
    </StateNote>
  );
}

export function ListEmpty() {
  return (
    <StateNote
      title={t('alert.empty_title')}
      glyph={<Icon name="bell" className="text-muted" />}
      actions={
        <Link to="/admin/dashboards" className={`${buttonClass()} no-underline`}>
          {t('alert.empty_go')}
        </Link>
      }
    >
      <p>{t('alert.empty_text')}</p>
      <p>{t('alert.empty_how')}</p>
    </StateNote>
  );
}

const FILTER_EMPTY: Record<Exclude<ListFilter, 'all'>, { title: MessageKey; glyph: 'check' | 'info' }> = {
  met: { title: 'alert.empty_met', glyph: 'check' },
  failed: { title: 'alert.empty_failed', glyph: 'check' },
  paused: { title: 'alert.empty_paused', glyph: 'info' },
};

/** A filter with no rows: said in one line with the way back to the whole list. */
export function FilterEmpty({ filter, onAll }: { filter: Exclude<ListFilter, 'all'>; onAll: () => void }) {
  const note = FILTER_EMPTY[filter];
  return (
    <StateNote title={t(note.title)} glyph={<Icon name={note.glyph} className={note.glyph === 'check' ? 'text-up' : 'text-muted'} />} actions={<Button onClick={onAll}>{t('alert.show_all')}</Button>} />
  );
}

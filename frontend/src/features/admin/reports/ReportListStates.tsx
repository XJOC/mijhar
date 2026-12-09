import { Link } from 'react-router';

import { canRetry } from '../../../api/errors';
import { Button, buttonClass } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { t, type MessageKey } from '../../../i18n';
import { StateNote } from '../../mail/StateNote';
import type { ListFilter } from './reportStatus';

export function ReportListError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <StateNote alert title={t('report.list_error')} glyph={<Icon name="warn" className="text-down" />} actions={canRetry(error) ? <Button onClick={onRetry}>{t('action.retry')}</Button> : null}>
      <p>{t('report.list_error_text')}</p>
    </StateNote>
  );
}

export function ReportListEmpty() {
  return (
    <StateNote
      title={t('report.empty_title')}
      glyph={<Icon name="send" className="text-muted" />}
      actions={
        <Link to="/" className={`${buttonClass()} no-underline`}>
          {t('alert.empty_go')}
        </Link>
      }
    >
      <p>{t('report.empty_text')}</p>
      <p>{t('report.empty_how')}</p>
    </StateNote>
  );
}

const FILTER_EMPTY: Record<Exclude<ListFilter, 'all'>, { title: MessageKey; glyph: 'check' | 'info' }> = {
  attention: { title: 'report.empty_attention', glyph: 'check' },
  paused: { title: 'report.empty_paused', glyph: 'info' },
};

/** A filter with no rows: said in one line with the way back to the whole list. */
export function ReportFilterEmpty({ filter, onAll }: { filter: Exclude<ListFilter, 'all'>; onAll: () => void }) {
  const note = FILTER_EMPTY[filter];
  return (
    <StateNote title={t(note.title)} glyph={<Icon name={note.glyph} className={note.glyph === 'check' ? 'text-up' : 'text-muted'} />} actions={<Button onClick={onAll}>{t('alert.show_all')}</Button>} />
  );
}

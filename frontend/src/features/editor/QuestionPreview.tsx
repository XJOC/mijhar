import type { ReactNode } from 'react';

import type { Layout } from '../../api/types';
import { t } from '../../i18n';
import { boardClass } from '../dashboards/grid';

interface QuestionPreviewProps {
  card: ReactNode;
  layout: Layout;
}

/** The question alone, in the cells its page draws it in: it has no row and no neighbours. */
export function QuestionPreview({ card, layout }: QuestionPreviewProps) {
  return (
    <>
      <div className="flex min-h-control items-center text-label text-muted">
        <span>{t('question.preview_line')}</span>
      </div>
      <div className={boardClass(layout)}>{card}</div>
    </>
  );
}

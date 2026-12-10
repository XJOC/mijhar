import type { ReactNode } from 'react';

import type { Layout } from '../../api/types';
import { t } from '../../i18n';
import { boardClass } from '../dashboards/grid';

interface QuestionPreviewProps {
  card: ReactNode;
  /** On phones, where the run bar is folded away. */
  runButton: ReactNode;
  layout: Layout;
}

/** The question alone, in the cells its page draws it in: it has no row and no neighbours. */
export function QuestionPreview({ card, runButton, layout }: QuestionPreviewProps) {
  return (
    <>
      <div className="flex min-h-control items-center justify-between gap-3 text-label text-muted">
        <span>{t('question.preview_line')}</span>
        {runButton}
      </div>
      <div className={boardClass(layout)}>{card}</div>
    </>
  );
}

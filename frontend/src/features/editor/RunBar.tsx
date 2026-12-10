import type { ReactNode } from 'react';

import { errorMessage } from '../../api/errors';
import { t } from '../../i18n';
import { LockLine } from '../dashboards/Lock';
import { BuilderMeta, PreviewFailure, WaitingReason } from './BuilderQueryPanel';
import { RunMeta } from './QueryPanel';
import { RunButton } from './RunButton';
import type { BuilderCard } from './useBuilderCard';
import type { Preview } from './usePreview';

// What stands in place of the SQL block for someone who writes no SQL: when the preview ran, "تشغيل", and what
// went wrong. On phones "تشغيل" is beside the card instead.

interface BarProps {
  preview: Preview;
  onRun: () => void;
  primary: boolean;
}

const SECTION = 'flex flex-col gap-2 border-b border-seam px-6 pt-3 pb-2.5 max-sheet:px-4.5 max-phone:border-b-0 max-phone:px-3.5';

function Bar({ meta, onRun, primary, preview, disabled = false }: BarProps & { meta: ReactNode; disabled?: boolean }) {
  return (
    <div className="flex items-center justify-end gap-3 max-phone:hidden">
      {meta}
      <RunButton onRun={onRun} pending={preview.pending} primary={primary} disabled={disabled} shortcut />
    </div>
  );
}

/** A builder card for someone who writes no SQL: the question is in the settings column, and nothing is shown as SQL. */
export function QuestionRunBar({ builder, preview, onRun, primary }: BarProps & { builder: BuilderCard }) {
  return (
    <section className={`${SECTION} max-phone:order-4`}>
      <Bar meta={<BuilderMeta builder={builder} preview={preview} />} onRun={onRun} primary={primary} preview={preview} disabled={!builder.runnable} />
      <WaitingReason builder={builder} />
      {preview.error !== null && <PreviewFailure error={preview.error} onRerun={onRun} />}
    </section>
  );
}

/** A card whose looks alone are this person's: why, then the saved card's own run. */
export function LooksRunBar({ reason, preview, onRun, primary }: BarProps & { reason: string }) {
  return (
    // First on phones: it says what the settings under the preview can and cannot change.
    <section className={`${SECTION} max-phone:order-first max-phone:py-3`}>
      <LockLine>{reason}</LockLine>
      <Bar meta={<RunMeta preview={preview} stale={false} />} onRun={onRun} primary={primary} preview={preview} />
      {preview.error !== null && (
        <p role="alert" className="text-label text-down text-pretty">
          {t('build.card_failed')} {errorMessage(preview.error)}
        </p>
      )}
    </section>
  );
}

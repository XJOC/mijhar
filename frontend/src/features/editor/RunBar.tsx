import { errorMessage } from '../../api/errors';
import { LockLine } from '../dashboards/Lock';
import { useSubjectText } from '../questions/words';
import { RunMeta } from './QueryPanel';
import { RunButton } from './RunButton';
import type { Preview } from './usePreview';

interface RunProps {
  preview: Preview;
  /** The question has moved on since the shown result. */
  stale?: boolean;
  onRun: () => void;
  primary: boolean;
}

/** When the preview last ran, and "تشغيل". */
export function Run({ preview, stale = false, onRun, primary }: RunProps) {
  return (
    <>
      <RunMeta preview={preview} stale={stale} />
      <RunButton onRun={onRun} pending={preview.pending} primary={primary} shortcut className="max-phone:h-11" />
    </>
  );
}

/** In place of the SQL of a card whose looks alone are this person's: why, then the saved card's own run. */
export function LooksRunBar({ reason, preview, onRun, primary, tellError }: Omit<RunProps, 'stale'> & {
  reason: string;
  /** The answer below has no room for why a run failed. */
  tellError: boolean;
}) {
  const words = useSubjectText();
  return (
    <section className="flex shrink-0 flex-wrap items-center justify-end gap-x-3 gap-y-2 px-6 py-2 max-phone:px-4">
      <LockLine className="flex-[1_1_24rem]">{reason}</LockLine>
      <Run preview={preview} onRun={onRun} primary={primary} />
      {tellError && preview.error !== null && (
        <p role="alert" className="basis-full text-control text-down text-pretty">
          {words('build.card_failed')} {errorMessage(preview.error)}
        </p>
      )}
    </section>
  );
}

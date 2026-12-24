import { useRef, useState, type ReactNode } from 'react';

import type { QueryResult, VisualConfig } from '../../api/types';
import { Button } from '../../components/Button';
import { Icon } from '../../components/icons';
import { showToast } from '../../components/toast';
import { plural, t } from '../../i18n';
import { CardReceipt } from '../dashboards/CardReceipt';
import { NAMED_ACTION, type FormatChoice } from '../dashboards/cardTools';
import { formatNumber } from '../dashboards/charts/format';
import { DownloadMenu } from '../dashboards/DownloadMenu';
import { rowsOutcome, useReceipt } from '../export/receipt';
import { useExportJob } from '../export/useExportJob';
import { resultToText } from './copyText';
import { downloadResult, resultFileName, type ResultFiles, type ResultFormat } from './resultFile';

const FORMATS: Record<ResultFormat, Pick<FormatChoice, 'name' | 'extension' | 'label'>> = {
  xlsx: { name: 'Excel', extension: '.xlsx', label: t('widget.download_xlsx') },
  csv: { name: 'CSV', extension: '.csv', label: t('widget.download_csv') },
  json: { name: 'JSON', extension: '.json', label: t('result.download_json') },
};

interface ResultToolsInput {
  /** The result on the screen; null while there is none, which holds both buttons. */
  result: QueryResult | null;
  files: ResultFiles | null;
  title: string;
  /** How the result is drawn. A pivot in levels has no copy: its rows hold every total beside what it adds up. */
  visual: VisualConfig;
  /** Among a page's named actions the buttons are two of them: quiet, and on phones an icon over one word. */
  named?: boolean;
  /** Where the focus goes back to when the receipt leaves, on a screen that shows the rows and not the buttons. */
  origin?: () => HTMLElement | null;
}

/** Copying and each file format as a row of a menu, for a screen whose line has no room for buttons. */
export interface ResultEntry {
  key: string;
  icon: 'copy' | 'download';
  label: string;
  disabled: boolean;
  onPick: () => void;
}

/** Whether the screen holds the first rows only, cut by the server or by the builder's preview. */
function isPartial(result: QueryResult, files: ResultFiles | null): boolean {
  const cap = files?.screenCap ?? null;
  return result.truncated || (cap !== null && result.rows.length >= cap);
}

function useCopy(result: QueryResult | null, partial: boolean, named: boolean) {
  // The result the browser would not copy; the line about it leaves with that result.
  const [refused, setRefused] = useState<QueryResult | null>(null);
  const count = result?.rows.length ?? 0;
  async function copy(shown: QueryResult) {
    try {
      await navigator.clipboard.writeText(resultToText(shown));
      setRefused(null);
      showToast({ text: plural('result.copied', count, formatNumber(count)) });
    } catch {
      // No clipboard without https, or the browser refused.
      setRefused(shown);
    }
  }
  const label = partial ? plural('result.copy_first', count, formatNumber(count)) : t('result.copy');
  const run = () => result !== null && void copy(result);
  const press = { 'aria-label': label, title: t('result.copy_hint'), disabled: result === null, onClick: run };
  return {
    entry: { key: 'copy', icon: 'copy', label, disabled: result === null, onPick: () => void run() } satisfies ResultEntry,
    // Short of room, one word shows; the whole name, with the count of a cut result, is still read out.
    button: named ? (
      <button type="button" {...press} className={NAMED_ACTION}>
        <Icon name="copy" />
        <span className="max-phone:hidden">{label}</span>
        <span className="phone:hidden">{t('question.short_copy')}</span>
      </button>
    ) : (
      <Button {...press} className="max-phone:h-11">
        <Icon name="copy" />
        <span className="max-phone:hidden @max-[1200px]:hidden">{label}</span>
        <span className="hidden @max-[1200px]:inline max-phone:inline">{t('question.short_copy')}</span>
      </Button>
    ),
    failure: refused !== null && refused === result && (
      <p role="alert" className="text-label text-down">
        {t('result.copy_failed')}
      </p>
    ),
  };
}

/**
 * Taking a question's result away: "نسخ" puts what is on the screen on the clipboard without a query, and "تنزيل"
 * runs the same query once for a file. The page places the buttons or the menu's rows, and the line that says how it
 * went.
 */
export function useResultTools({ result, files, title, visual, named = false, origin }: ResultToolsInput): { buttons: ReactNode; entries: ResultEntry[]; notice: ReactNode } {
  const copy = useCopy(result, result !== null && isPartial(result, files), named);
  const copies = visual.pivot_levels === undefined;
  const job = useExportJob();
  const [format, setFormat] = useState<ResultFormat>('xlsx');
  const receipt = useReceipt(job, format);
  const running = job.state.phase === 'running';
  const download = useRef<HTMLButtonElement>(null);

  function start(source: ResultFiles, next: ResultFormat) {
    const name = resultFileName(title, next);
    setFormat(next);
    void job.run(async (signal) => rowsOutcome({ id: 0, title }, await downloadResult(source, next, name, signal), name, next === 'xlsx' ? 1 : 0));
  }

  const formats = (files?.formats ?? []).map((id): FormatChoice => ({ id, ...FORMATS[id], onSelect: () => files !== null && start(files, id) }));
  // The receipt's button leaves when it is pressed, so the focus goes back to where the download began.
  const then = (act: () => void) => () => {
    act();
    if (origin !== undefined) origin()?.focus();
    else download.current?.focus();
  };
  // What is on the screen now, which a run since the failure may have changed.
  const retry = () => (files === null ? job.retry() : start(files, format));
  const held = running || result === null || files === null;
  return {
    entries: [...(copies ? [copy.entry] : []), ...formats.map((one): ResultEntry => ({ key: one.id, icon: 'download', label: one.label, disabled: held, onPick: one.onSelect }))],
    buttons: (
      // One group, so a row that wraps keeps them together; among named actions each is one of the row's own.
      <div className={named ? 'contents' : 'flex flex-wrap items-center gap-2 max-phone:gap-1.5 max-[360px]:contents'}>
        {copies && copy.button}
        <DownloadMenu
          page
          className={named ? `${NAMED_ACTION} aria-disabled:cursor-not-allowed aria-disabled:opacity-60` : undefined}
          busy={running}
          buttonRef={download}
          tool={{ id: 'download', icon: 'download', label: t(running ? 'widget.exporting' : 'result.download_menu'), disabled: !running && (result === null || files === null), formats }}
        />
      </div>
    ),
    notice: (receipt !== null || copy.failure) && (
      <>
        {copy.failure}
        {receipt !== null && <CardReceipt page receipt={receipt} onCancel={then(job.cancel)} onRetry={then(retry)} onClose={then(job.dismiss)} />}
      </>
    ),
  };
}

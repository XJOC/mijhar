import { Fragment, useEffect, useState, type ReactNode } from 'react';

import type { Tab } from '../../api/types';
import { Icon } from '../../components/icons';
import { plural, t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import { cardsSummary } from './summary';
import type { ExportFormat, ExportOutcome, JobState } from './useExportJob';

interface ReceiptStripProps {
  state: JobState;
  /** What the export makes, which words the strip. */
  format: ExportFormat;
  /** The applied filters as one line, for the ready detail. */
  filters: string;
  /** The dashboard has tabs, and the one tab the file covered when it covered one. */
  tabbed: boolean;
  tab: Tab | null;
  onCancel: () => void;
  onRebuild: () => void;
  onClose: () => void;
}

// A seamed strip across the main column; on phones a fixed bar above the bottom edge (docs/design/share.md, "The receipt strip").
const STRIP =
  'sticky top-0 z-20 mt-3.5 flex items-start gap-3 rounded-md border border-seam-strong bg-panel px-3.5 py-2.5 max-phone:fixed max-phone:inset-x-3 max-phone:top-auto max-phone:bottom-2.5 max-phone:mt-0 max-phone:flex-wrap max-phone:bg-panel-2';
const BUTTON =
  'inline-flex h-option items-center rounded-sm border border-seam-strong px-2.5 text-label font-medium whitespace-nowrap text-ink transition-colors duration-150 ease-standard hover:bg-panel-2 max-phone:h-10';

function Row({ icon, title, detail, actions, children, alert = false }: { icon: ReactNode; title: ReactNode; detail?: ReactNode; actions: ReactNode; children?: ReactNode; alert?: boolean }) {
  return (
    <div role={alert ? 'alert' : 'status'} className={STRIP}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-control font-medium text-pretty">{title}</p>
        {detail !== undefined && <p className="text-label text-muted text-pretty">{detail}</p>}
        {children}
      </div>
      <div className="flex shrink-0 gap-2 max-phone:w-full max-phone:[&>*]:flex-1">{actions}</div>
    </div>
  );
}

/** A message with `{name}` holes filled by nodes, so the figures keep their own face and direction inside the sentence. */
function holes(template: string, values: Record<string, ReactNode>): ReactNode[] {
  return template.split(/(\{[a-z]+\})/).map((part, index) => <Fragment key={index}>{/^\{[a-z]+\}$/.test(part) ? (values[part.slice(1, -1)] ?? part) : part}</Fragment>);
}

function Digits({ children }: { children: ReactNode }) {
  return (
    <span dir="ltr" className="font-figure text-figure-small">
      {children}
    </span>
  );
}

/** What was lost, one row per card: its name and the cause. */
function LostList({ lost }: { lost: ExportOutcome['lost'] }) {
  return (
    <ul className="mt-1.5 flex flex-col gap-0.5 text-label">
      {lost.map((card) => (
        <li key={card.id} className="flex flex-wrap gap-x-3 text-ink-2">
          <span className="font-medium">{card.title}</span>
          <span className="text-muted">{card.cause}</span>
        </li>
      ))}
    </ul>
  );
}

/** A workbook is prepared by the server, which answers once: only the time passing can be shown. */
function RunningFile({ onCancel }: { onCancel: () => void }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((passed) => passed + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <Row
      icon={<Icon name="refresh" className="animate-spin text-muted" />}
      title={t('strip.running_xlsx')}
      detail={t('strip.running_xlsx_detail').replace('{time}', plural('strip.seconds', seconds, formatNumber(seconds)))}
      actions={
        <button type="button" onClick={onCancel} className={BUTTON}>
          {t('receipt.cancel')}
        </button>
      }
    />
  );
}

function Running({ done, total, onCancel }: { done: number; total: number; onCancel: () => void }) {
  const share = total === 0 ? 0 : Math.round((done / total) * 100);
  return (
    <Row
      icon={<Icon name="refresh" className="animate-spin text-muted" />}
      title={t('strip.running_pdf')}
      detail={holes(t('strip.running_detail'), { done: <Digits>{formatNumber(done)}</Digits>, total: <Digits>{formatNumber(total)}</Digits> })}
      actions={
        <button type="button" onClick={onCancel} className={BUTTON}>
          {t('receipt.cancel')}
        </button>
      }
    >
      <div role="progressbar" aria-label={t('strip.progress')} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} className="mt-2 h-1 overflow-hidden rounded-full bg-grid">
        <div className="h-full bg-ink-2 transition-[width] duration-150 ease-standard" style={{ width: `${String(share)}%` }} />
      </div>
    </Row>
  );
}

function Finished({ state, format, filters, tabbed, tab, onRebuild, onClose }: Omit<ReceiptStripProps, 'onCancel'> & { state: Extract<JobState, { phase: 'ready' | 'partial' }> }) {
  const { outcome } = state;
  const close = (
    <button type="button" onClick={onClose} className={BUTTON}>
      {t('receipt.close')}
    </button>
  );
  const cards = cardsSummary({ queries: outcome.cards, tabs: outcome.tabs }, tab, tabbed);
  if (state.phase === 'ready') {
    return (
      <Row
        icon={<Icon name="check" className="text-up" />}
        title={t('strip.ready_title').replace('{name}', outcome.fileName)}
        detail={
          format === 'xlsx'
            ? t('strip.ready_detail_xlsx').replace('{sheets}', plural('export.sheets', outcome.sheets, formatNumber(outcome.sheets))).replace('{filters}', filters)
            : t('strip.ready_detail').replace('{pages}', plural('export.pages', outcome.pages, formatNumber(outcome.pages))).replace('{cards}', cards).replace('{filters}', filters)
        }
        actions={close}
      />
    );
  }
  return (
    <Row
      icon={<Icon name="warn" className="text-warn" />}
      title={
        <>
          {t('strip.partial_lead')} <span className="font-semibold text-warn">{t('strip.partial_word')}</span>
        </>
      }
      detail={t(format === 'xlsx' ? 'strip.partial_detail_xlsx' : 'strip.partial_detail')}
      actions={
        <>
          <button type="button" onClick={onRebuild} className={BUTTON}>
            {t('strip.rebuild')}
          </button>
          {close}
        </>
      }
    >
      <LostList lost={outcome.lost} />
    </Row>
  );
}

/**
 * The strip under the dashboard's title row: it says an export is running, that
 * it finished, or what it lost. It stays until closed or replaced, and is
 * never a clean success for a file that lost something.
 */
export function ReceiptStrip({ state, format, filters, tabbed, tab, onCancel, onRebuild, onClose }: ReceiptStripProps) {
  if (state.phase === 'idle') {
    return null;
  }
  if (state.phase === 'running') {
    return format === 'xlsx' ? <RunningFile onCancel={onCancel} /> : <Running done={state.done} total={state.total} onCancel={onCancel} />;
  }
  if (state.phase === 'failed') {
    return (
      <Row
        alert
        icon={<Icon name="warn" className="text-down" />}
        title={
          <>
            <span className="font-semibold text-down">{t('strip.failed_lead')}</span> {t(format === 'xlsx' ? 'strip.failed_title_xlsx' : 'strip.failed_title')}
          </>
        }
        detail={state.cause}
        actions={
          <>
            <button type="button" onClick={onRebuild} className={BUTTON}>
              {t('receipt.retry')}
            </button>
            <button type="button" onClick={onClose} className={BUTTON}>
              {t('receipt.close')}
            </button>
          </>
        }
      />
    );
  }
  return <Finished state={state} format={format} filters={filters} tabbed={tabbed} tab={tab} onRebuild={onRebuild} onClose={onClose} />;
}

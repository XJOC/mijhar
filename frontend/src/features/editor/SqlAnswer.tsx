import { useId, useState } from 'react';
import { createPortal } from 'react-dom';

import { ChartTypeIcon } from '../../components/ChartTypeIcon';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { SettingsToggle, type DisplaySettings } from '../builder/DeskSide';
import { hasPeriod } from '../dashboards/AnalyticCard';
import { drawingFace } from '../dashboards/drawingFace';
import { useSubjectText } from '../questions/words';
import { useResultTools } from '../results/useResultTools';
import { AnswerArea, RowsStage } from './AnswerArea';
import { EditorTabs, tabPanel } from './EditorTabs';
import type { PreviewFrame } from './FramedCard';
import { TableDisplay } from './TableDisplay';
import type { CardDraft } from './useCardDraft';

interface SqlAnswerProps {
  draft: CardDraft;
  frame: PreviewFrame | null;
  settings: DisplaySettings;
  /** Where the table's own settings are drawn; null while the display settings are shut. */
  slot: HTMLElement | null;
}

const PANEL = 'flex flex-1 flex-col';

/** Under a question's SQL: one line of tools, then the drawing it makes or the rows it returned. */
export function SqlAnswer({ draft, frame, settings, slot }: SqlAnswerProps) {
  const { form, preview } = draft;
  const words = useSubjectText();
  const id = useId();
  const [tab, setTab] = useState<'card' | 'rows'>('card');
  // Held here, over what a new run mounts again, so a download outlives the preview it was started from.
  const tools = useResultTools({ result: preview.result, files: preview.files, title: draft.name, visual: form.visual_config, named: true });
  // A comparison stays on its board: its days are neither copied nor downloaded.
  const comparison = hasPeriod(form, preview.result);
  // On a question's stage a table is its rows already; in a card's place on its board it shows a few of them.
  const same = frame === null && form.chart_type === 'table';
  const open = same ? 'card' : tab;
  return (
    <TableDisplay key={form.project_id} draft={draft}>{(controls) => (
      <>
        {slot !== null && createPortal(controls, slot)}
        {/* Positioned, or the words kept for screen readers leave the line and widen the page. */}
        <div className="relative flex flex-wrap items-center gap-x-2 gap-y-1 px-6 py-2 max-phone:px-4">
          {!same && (
            <EditorTabs id={id} label={t('preview.title')} open={open} onOpen={setTab} tabs={[
              { id: 'card', word: <><ChartTypeIcon type={drawingFace(form.chart_type, form.visual_config, preview.result ?? undefined).icon} />{words('editor.tab_card')}</> },
              { id: 'rows', word: <><Icon name="table" />{t('editor.tab_rows')}</> },
            ]} />
          )}
          <div className="flex flex-auto items-center gap-0.5 max-phone:grid max-phone:w-full max-phone:auto-cols-fr max-phone:grid-flow-col">
            <SettingsToggle settings={settings} />
            <span className="flex-1 max-phone:hidden" />
            {!comparison && tools.buttons}
          </div>
        </div>
        {!comparison && tools.notice && <div className="px-6 pb-2 max-phone:px-4">{tools.notice}</div>}
        <div {...(same ? {} : tabPanel(id, 'card'))} hidden={open !== 'card'} className={PANEL}><AnswerArea draft={draft} frame={frame} onRun={draft.run} /></div>
        {!same && <div {...tabPanel(id, 'rows')} hidden={open !== 'rows'} className={PANEL}>{open === 'rows' && <RowsStage draft={draft} />}</div>}
      </>
    )}</TableDisplay>
  );
}

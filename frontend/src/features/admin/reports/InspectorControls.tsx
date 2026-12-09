import { Link } from 'react-router';

import type { ReportDetail } from '../../../api/types';
import { Button, buttonClass } from '../../../components/Button';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { reportPath } from './reportPaths';
import { peopleWords, receiving } from './reportWords';

interface InspectorControlsProps {
  report: ReportDetail;
  /** The dates a send now would cover; empty when the dashboard has no closed period. */
  covers: string;
  sendOff: boolean;
  pauseOff: boolean;
  /** Whether the send-now question is open. */
  asking: boolean;
  onAsk: (asking: boolean) => void;
  onSend: () => void;
  onPause: () => void;
}

/** "أرسل الآن", "تعديل" and "إيقاف مؤقت" at equal widths, with the send confirmed in place. */
export function InspectorControls({ report, covers, sendOff, pauseOff, asking, onAsk, onSend, onPause }: InspectorControlsProps) {
  const people = peopleWords(receiving(report));
  const question = covers === '' ? fill(t('report.send_confirm'), { people }) : fill(t('report.send_confirm_dates'), { people, dates: covers });
  return (
    <div className="flex flex-col gap-3 px-4">
      <div className="grid grid-cols-3 gap-2 [&>*]:w-full">
        <Button disabled={sendOff} onClick={() => onAsk(true)}>
          {t('report.send_now')}
        </Button>
        <Link to={reportPath(report.id, '/edit')} className={`${buttonClass()} no-underline`}>
          {t('action.edit')}
        </Link>
        <Button disabled={pauseOff} onClick={onPause}>
          {report.paused ? t('alert.resume') : t('alert.pause')}
        </Button>
      </div>
      {asking && !sendOff && (
        <div role="group" aria-label={t('report.send_confirm_label')} className="flex flex-col gap-2.5 rounded-md border border-seam bg-bg p-3 text-label text-ink-2">
          <p className="text-pretty">{question}</p>
          <div className="flex gap-2">
            <Button variant="primary" onClick={onSend}>
              {t('report.send_confirm_yes')}
            </Button>
            <Button onClick={() => onAsk(false)}>{t('action.cancel')}</Button>
          </div>
        </div>
      )}
    </div>
  );
}

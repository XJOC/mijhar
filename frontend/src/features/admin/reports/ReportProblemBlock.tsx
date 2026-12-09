import { Link } from 'react-router';

import { Button, buttonClass } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';
import { cardEditorPath } from '../../dashboards/cardTools';
import { fill } from '../../dashboards/drill';
import { TestConnection } from '../alerts/ProblemBlock';
import { reportPath } from './reportPaths';
import type { Problem } from './reportProblem';

interface ReportProblemBlockProps {
  reportId: number;
  problem: Problem;
  /** A send cannot start now: mail is off, the report is paused or one is already running. */
  sendOff: boolean;
  removing: boolean;
  onResend: () => void;
  onRemove: (userId: number) => void;
}

function Actions({ reportId, problem, sendOff, removing, onResend, onRemove }: ReportProblemBlockProps) {
  const link = `${buttonClass()} no-underline`;
  const project = problem.testProjectId;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {project !== null && <TestConnection project={() => project} />}
      {problem.openCard !== null && (
        <Link to={cardEditorPath(problem.openCard)} className={link}>
          {t('alert.open_card')}
        </Link>
      )}
      {problem.arrivedRun !== null && (
        <Link to={reportPath(reportId, `/runs/${String(problem.arrivedRun)}`)} className={link}>
          {t('report.how_arrived')}
        </Link>
      )}
      {problem.edit && (
        <Link to={reportPath(reportId, '/edit')} className={link}>
          {t('report.change_recipients')}
        </Link>
      )}
      {problem.resend && (
        <Button disabled={sendOff} onClick={onResend}>
          {t('report.resend')}
        </Button>
      )}
      {problem.remove.map((person) => (
        <Button key={person.id} disabled={removing} onClick={() => onRemove(person.id)}>
          {fill(t('alert.remove_recipient'), { name: person.name })}
        </Button>
      ))}
    </div>
  );
}

/** What the last send did not deliver: the result, why, what to do, and the way to do it. No machine code. */
export function ReportProblemBlock(props: ReportProblemBlockProps) {
  const { problem } = props;
  const tone = problem.tone === 'failed' ? 'border-down-line bg-down-wash' : 'border-warn/60 bg-warn/10';
  return (
    <section role="status" aria-label={t(problem.heading)} className={`mx-4 flex flex-col gap-2 rounded-md border px-3.5 py-3 ${tone}`}>
      <h3 className={`flex items-center gap-1.5 text-control font-semibold ${problem.tone === 'failed' ? 'text-down' : 'text-warn'}`}>
        <Icon name="warn" size={15} />
        {t(problem.heading)}
      </h3>
      {problem.causes.map((cause) => (
        <p key={cause} className="text-label text-ink-2 text-pretty">
          {cause}
        </p>
      ))}
      {problem.fix !== null && (
        <p className="text-label text-ink-2 text-pretty">
          <span className="font-medium text-ink">{t('alert.what_to_do')} </span>
          {t(problem.fix)}
        </p>
      )}
      <Actions {...props} />
    </section>
  );
}

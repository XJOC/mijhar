import { EmptyState } from '../../../components/EmptyState';
import { t } from '../../../i18n';
import { useSubjectText } from '../../questions/words';
import { problemMessage, type ChartProblem } from './problem';

interface ChartProblemViewProps {
  problem: ChartProblem;
}

/** An empty result reads as empty; anything else is a widget setting the admin must fix. */
export function ChartProblemView({ problem }: ChartProblemViewProps) {
  const words = useSubjectText();
  if (problem.kind === 'empty') {
    return <EmptyState message={t('result.empty')} />;
  }
  return (
    <p role="alert" className="py-4 text-control text-ink-2 text-pretty">
      {words(problemMessage(problem))}
      {problem.kind === 'missing_column' && (
        <>
          {' '}
          <code dir="ltr" className="font-mono text-figure text-muted">
            {problem.column}
          </code>
        </>
      )}
    </p>
  );
}

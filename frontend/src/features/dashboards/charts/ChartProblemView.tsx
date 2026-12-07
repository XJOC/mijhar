import { EmptyState } from '../../../components/EmptyState';
import { t } from '../../../i18n';
import { problemMessage, type ChartProblem } from './problem';

interface ChartProblemViewProps {
  problem: ChartProblem;
}

/** An empty result reads as empty; anything else is a widget setting the admin must fix. */
export function ChartProblemView({ problem }: ChartProblemViewProps) {
  if (problem.kind === 'empty') {
    return <EmptyState message={t('result.empty')} />;
  }
  return (
    <p role="alert" className="py-6 text-center text-negative">
      {t(problemMessage(problem))}
      {problem.kind === 'missing_column' && (
        <>
          {' '}
          <code dir="ltr" className="font-mono">
            {problem.column}
          </code>
        </>
      )}
    </p>
  );
}

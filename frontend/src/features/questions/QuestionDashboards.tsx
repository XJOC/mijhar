import { Link } from 'react-router';

import type { Question, QuestionDashboard } from '../../api/types';
import { Icon } from '../../components/icons';
import { plural, t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import { useGridShape } from '../workspace/data/grids';
import { findFolder, pathName } from '../workspace/treeModel';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';

const COLUMNS = 'grid-cols-3 max-[1060px]:grid-cols-2 max-phone:grid-cols-1';

/** One dashboard that shows the question, with the folders it sits in. */
function Board({ dashboard, cell }: { dashboard: QuestionDashboard; cell: string }) {
  const tree = useWorkspaceTree();
  const path = tree.data === undefined ? null : findFolder(tree.data.projects, dashboard.folder_id);
  return (
    <li className={`${cell} flex min-w-0 items-start gap-2.5 p-3 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-accent`}>
      <Icon name="grid" className="mt-1 text-muted" />
      <span className="flex min-w-0 flex-col">
        <Link
          to={`/dashboards/${String(dashboard.id)}`}
          className="truncate text-control font-medium text-ink no-underline outline-none after:absolute after:inset-0 after:content-['']"
        >
          {dashboard.title}
        </Link>
        {path !== null && <span className="truncate text-label-small text-muted">{pathName(path)}</span>}
      </span>
    </li>
  );
}

/** "في اللوحات": where else the question is read, and so what a change of it reaches. */
export function QuestionDashboards({ question }: { question: Question }) {
  const { grid, cell } = useGridShape();
  const { dashboards, hidden_dashboards: hidden, trashed_dashboards: trashed } = question;
  const total = dashboards.length + hidden + trashed;
  return (
    <section aria-labelledby="question-boards" className="mt-6.5">
      <h2 id="question-boards" className="mb-2.5 text-title font-semibold">
        {t('question.boards')}
        {total > 0 && <span className="ms-2 font-figure text-figure-small font-normal text-muted">{formatNumber(total)}</span>}
      </h2>
      {total === 0 && <p className="text-control text-muted">{t('question.no_boards')}</p>}
      {dashboards.length > 0 && (
        <ul className={`${grid} ${COLUMNS}`}>
          {dashboards.map((dashboard) => (
            <Board key={dashboard.id} dashboard={dashboard} cell={cell} />
          ))}
        </ul>
      )}
      {hidden > 0 && (
        <p className="mt-2 text-label text-muted">{plural(dashboards.length > 0 ? 'question.hidden_boards' : 'question.only_hidden', hidden, formatNumber(hidden))}</p>
      )}
      {trashed > 0 && <p className="mt-2 text-label text-muted">{plural('question.trashed_boards', trashed, formatNumber(trashed))}</p>}
    </section>
  );
}

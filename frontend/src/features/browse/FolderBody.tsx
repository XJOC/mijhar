import { t } from '../../i18n';
import { folderOf, managesFolder, type FolderPath } from '../workspace/treeModel';
import { dashboardsMatching } from './browseModel';
import { useEditing } from './editing';
import { FolderGroup } from './FolderGroup';
import { placeAmong } from './folderMenu';
import { FolderQuestions, questionsMatching, useFolderQuestions } from './FolderQuestions';
import { NoMatch } from './MapParts';
import { MAP_COLUMNS } from './spans';
import { NewFolderStrip } from './Strips';

/** The folders inside the page's folder as sections packed on the page, then its own dashboards and questions. */
export function FolderBody({ path, filter, onClearFilter }: { path: FolderPath; filter: string; onClearFilter: () => void }) {
  const { editing, admin } = useEditing();
  const folder = folderOf(path);
  const inner = folder.folders;
  const filtering = filter.trim() !== '';
  const questions = useFolderQuestions(folder);
  // A question list still on its way may hold a match.
  const asked = questions.count > 0 && (questions.query.data === undefined || questionsMatching(questions.query.data, filter).length > 0);
  const matches = asked || [folder, ...inner].some((item) => dashboardsMatching(item, filter).length > 0);
  const adding = editing.kind === 'new-dashboard' && editing.folderId === folder.id;
  // A folder holding questions alone is not empty, so it draws no empty dashboard list.
  const own = folder.dashboards.length > 0 || (inner.length === 0 && questions.count === 0) || adding;
  // Its dashboards are headed when something else shares the page with them, and some are on show.
  const headed = (inner.length > 0 || questions.count > 0) && dashboardsMatching(folder, filter).length > 0;
  return (
    <>
      {editing.kind === 'new-folder' && editing.parentId === folder.id && (
        <div className="mt-4.5">
          <NewFolderStrip parentId={folder.id} />
        </div>
      )}
      {filtering && !matches && <NoMatch message={t('browse.no_dashboard_match').replace('{text}', filter.trim())} onClear={onClearFilter} />}
      {inner.length > 0 && (
        <div className={`mt-4.5 grid gap-x-4 gap-y-6.5 ${MAP_COLUMNS}`}>
          {inner.map((item) => (
            <FolderGroup key={item.id} folder={item} withHead place={placeAmong(inner, item.id)} managed={managesFolder([...path, item], admin)} filter={filter} />
          ))}
        </div>
      )}
      {own && (
        <div className="mt-6.5">
          {headed && <h2 className="mb-2.5 text-title font-semibold">{t(inner.length > 0 ? 'browse.own_dashboards' : 'browse.dashboards_heading')}</h2>}
          <FolderGroup folder={folder} withHead={false} filter={filter} />
        </div>
      )}
      <FolderQuestions count={questions.count} query={questions.query} filter={filter} />
    </>
  );
}

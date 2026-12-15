import type { WorkspaceDatabase } from '../../api/types';
import { Field, inputClass } from '../../components/form';
import { t } from '../../i18n';
import { folderOf, pathName, type FolderPath } from '../workspace/treeModel';
import { databaseChoices, type DraftSelections, type DraftSource } from './draftSources';

interface DestinationProps {
  folders: FolderPath[];
  databases: WorkspaceDatabase[];
  sources: DraftSource[];
  folderId: string;
  selected: DraftSelections;
  busy: boolean;
  onFolder: (id: string) => void;
  onDatabase: (source: string | null, id: string) => void;
}

function DatabaseField({ source, databases, selected, busy, onDatabase }: Pick<DestinationProps,
  'databases' | 'selected' | 'busy' | 'onDatabase'> & { source: DraftSource }) {
  const choices = databaseChoices(source, databases, selected);
  const chosen = choices.find((db) => db.id === selected.get(source.name));
  const label = source.name === null ? t('editor.database')
    : t('draft.source_label').replace('{source}', () => `\u2068${source.name}\u2069`);
  const engine = t(`projects.kind_${source.engine}`);

  return (
    <Field label={label} hint={choices.length === 0 ? `${engine} · ${t('draft.source_empty')}` : engine}>
      {(props) => (
        <select {...props} value={chosen?.id ?? ''} disabled={busy || choices.length === 0}
          onChange={(event) => onDatabase(source.name, event.target.value)} className={inputClass}>
          <option value="">{t('draft.pick_database')}</option>
          {choices.map((db) => <option key={db.id} value={db.id}>{`\u2068${db.name}\u2069 · \u2066#${db.id}\u2069`}</option>)}
        </select>
      )}
    </Field>
  );
}

export function DraftDestinations({ folders, databases, sources, folderId, selected, busy, onFolder, onDatabase }: DestinationProps) {
  const legacy = sources[0]?.name === null;
  return (
    <div className="flex flex-col gap-2 [overflow-wrap:anywhere]">
      <p className="text-label-small text-muted">{t(legacy ? 'draft.destination' : 'draft.destination_v2')}</p>
      <div className="grid gap-2 phone:grid-cols-2">
        <Field label={t('question.folder')}>
          {(props) => (
            <select {...props} value={folderId} disabled={busy} onChange={(event) => onFolder(event.target.value)} className={inputClass}>
              <option value="">{t('draft.pick_folder')}</option>
              {folders.map((path) => <option key={folderOf(path).id} value={folderOf(path).id}>{pathName(path)}</option>)}
            </select>
          )}
        </Field>
        {sources.map((source) => (
          <DatabaseField key={source.name ?? ''} source={source} databases={databases} selected={selected}
            busy={busy} onDatabase={onDatabase} />
        ))}
      </div>
    </div>
  );
}

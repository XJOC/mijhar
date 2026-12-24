import { useId } from 'react';

import { inputClass } from '../../components/form';
import { t } from '../../i18n';
import { folderOf, pathName, type FolderPath } from '../workspace/treeModel';

interface FolderPickProps {
  folders: readonly FolderPath[];
  value: number;
  onChange: (folderId: number) => void;
  /** The label over the select, as the save dialog has its fields, and not beside it. */
  stacked?: boolean;
  disabled?: boolean;
}

/** "المجلد": where a question is saved. */
export function FolderPick({ folders, value, onChange, stacked = false, disabled = false }: FolderPickProps) {
  const id = useId();
  return (
    <span className={`flex min-w-0 ${stacked ? 'flex-col gap-1' : 'items-center gap-2'}`}>
      <label htmlFor={id} className={stacked ? 'text-label font-medium text-ink-2' : 'shrink-0 text-label text-muted'}>
        {t('question.folder')}
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        className={`${inputClass} ${stacked ? '' : 'w-auto max-w-64'}`}
      >
        {folders.map((path) => (
          <option key={folderOf(path).id} value={folderOf(path).id}>
            {pathName(path)}
          </option>
        ))}
      </select>
    </span>
  );
}

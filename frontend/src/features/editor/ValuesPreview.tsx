import { useId, useState, type ReactNode } from 'react';

import { errorMessage } from '../../api/errors';
import { Skeleton } from '../../components/Skeleton';
import { bodyCellClass, headCellClass, tableFrameClass } from '../../components/tableStyles';
import { plural, t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import { VALUE_LIST_LIMIT, readValueList, type ValueList } from '../dashboards/valueList';
import { useSubjectText } from '../questions/words';
import { columnRoles, previewRows } from './previewValues';
import { ViewerLook } from './ViewerLook';
import type { Preview } from './usePreview';

type TabId = 'viewer' | 'values';

const TAB =
  'min-h-control border-b-2 border-transparent text-control text-muted transition-colors duration-150 ease-standard hover:text-ink aria-selected:border-accent aria-selected:font-medium aria-selected:text-ink';

/** The sentence with each `{name}` drawn as an LTR column name, so Latin names keep their place in Arabic text. */
function withNames(template: string, names: Readonly<Record<string, string>>): ReactNode[] {
  return template.split(/(\{\w+\})/).map((part, index) => {
    const name = names[part.slice(1, -1)];
    return name === undefined ? (
      part
    ) : (
      <code key={index} dir="ltr" className="font-mono text-mono-small text-ink">
        {name}
      </code>
    );
  });
}

/** Which column the cards receive and which the viewer reads, in one sentence. */
function Summary({ columns }: { columns: readonly string[] }) {
  const words = useSubjectText();
  const roles = columnRoles(columns);
  if (roles === null) {
    return null;
  }
  const template = words(roles.shown === null ? 'filters.values_sum_one' : 'filters.values_sum_two');
  return <p className="text-control text-ink-2 text-pretty">{withNames(template, { sent: roles.sent, shown: roles.shown ?? '' })}</p>;
}

export function ValuesTable({ list }: { list: ValueList }) {
  const words = useSubjectText();
  const { shown, rest } = previewRows(list);
  return (
    <div className={tableFrameClass}>
      <table className="w-full text-control">
        <thead>
          <tr>
            <th className={headCellClass}>{words(list.labelled ? 'filters.values_col_sent' : 'filters.values_col_both')}</th>
            {list.labelled && <th className={headCellClass}>{t('filters.values_col_shown')}</th>}
          </tr>
        </thead>
        <tbody>
          {shown.map((option) => (
            <tr key={option.value}>
              <td className={`${bodyCellClass} font-mono text-code text-ink-2`}>{option.value}</td>
              {list.labelled && <td className={bodyCellClass}>{option.label}</td>}
            </tr>
          ))}
          {rest > 0 && (
            <tr>
              <td colSpan={list.labelled ? 2 : 1} className={`${bodyCellClass} text-label text-muted`}>
                {plural('filters.values_rest', rest, formatNumber(rest))}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

interface PreviewListProps {
  label: string;
  multiple: boolean;
  list: ValueList;
  columns: readonly string[];
}

/** The two tabs of a good preview: the list as the viewer sees it, and the values it sends. */
function PreviewList({ label, multiple, list, columns }: PreviewListProps) {
  const [tab, setTab] = useState<TabId>('viewer');
  const id = useId();
  const tabButton = (which: TabId, text: string) => (
    <button key={which} type="button" role="tab" id={`${id}-${which}`} aria-selected={tab === which} aria-controls={`${id}-pane`} onClick={() => setTab(which)} className={TAB}>
      {text}
    </button>
  );
  return (
    <>
      <Summary columns={columns} />
      {list.truncated && (
        <p className="rounded-md border border-seam-strong px-3 py-2.5 text-label text-ink-2 text-pretty">
          {t('filters.values_over').replaceAll('{count}', formatNumber(VALUE_LIST_LIMIT))}
        </p>
      )}
      {list.options.length === 0 ? (
        <p className="text-control text-ink-2">{t('filters.values_empty')}</p>
      ) : (
        <>
          <div role="tablist" aria-label={t('filters.values_tabs')} className="flex flex-wrap gap-x-5 border-b border-seam">
            {tabButton('viewer', t('filters.values_tab_viewer'))}
            {tabButton('values', t('filters.values_tab_values'))}
          </div>
          <div role="tabpanel" id={`${id}-pane`} aria-labelledby={`${id}-${tab}`}>
            {tab === 'viewer' ? <ViewerLook label={label} multiple={multiple} list={list} /> : <ValuesTable list={list} />}
          </div>
        </>
      )}
    </>
  );
}

interface ValuesPreviewProps {
  preview: Preview;
  /** The SQL as typed now; a preview of older SQL dims, as the card editor's does. */
  sql: string;
  label: string;
  multiple: boolean;
}

/** What the viewer will get from the query: the list, the columns' roles, or the problem. */
export function ValuesPreview({ preview, sql, label, multiple }: ValuesPreviewProps) {
  if (preview.pending) {
    return <Skeleton lines={4} />;
  }
  if (preview.error !== null) {
    return (
      <div className="flex flex-col gap-1">
        <p role="alert" className="text-label text-down">
          {errorMessage(preview.error)}
        </p>
        <p className="text-label text-muted">{t('filters.values_failed_note')}</p>
      </div>
    );
  }
  if (preview.result === null) {
    return <p className="text-control text-muted">{t('filters.values_not_run')}</p>;
  }
  const read = readValueList(preview.result);
  return (
    <div className={`flex flex-col gap-2.5 ${preview.ranSql !== sql ? 'opacity-50' : ''}`}>
      {read.ok ? (
        <PreviewList label={label} multiple={multiple} list={read.list} columns={preview.result.columns} />
      ) : (
        <p role="alert" className="text-control text-down">
          {t(read.problem)}
        </p>
      )}
    </div>
  );
}

import { useState } from 'react';

import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import { useBuilderEnv } from './BuilderContext';
import { NoMatches, OptionRow, SearchField } from './Options';
import { Panel, PanelBody } from './Panel';
import { displayName, tableLabel } from './labels';
import { NameView } from './ui';

interface TablePanelProps {
  anchor: HTMLElement | null;
  current: string;
  /** The question already has choices, which a different table would start over. */
  hasChoices: boolean;
  onPick: (table: string) => void;
  onClose: () => void;
}

/** "اختر جدولاً": every table of the project, by the admin's name or the original, with its estimated rows. */
export function TablePanel({ anchor, current, hasChoices, onPick, onClose }: TablePanelProps) {
  const { schema, labels } = useBuilderEnv();
  const [text, setText] = useState('');
  const needle = text.trim().toLocaleLowerCase();
  const shown = schema.tables.filter((table) => {
    const label = tableLabel(labels, table.name) ?? '';
    return needle === '' || `${table.name} ${label}`.toLocaleLowerCase().includes(needle);
  });
  return (
    <Panel title={t('builder.pick_table')} anchor={anchor} onClose={onClose}>
      <SearchField value={text} onChange={setText} label={t('builder.search_table')} />
      <PanelBody>
        {hasChoices && <p className="px-3 pb-1 text-label text-muted text-pretty">{t('builder.table_restart')}</p>}
        {shown.length === 0 && <NoMatches />}
        {shown.map((table) => (
          <OptionRow key={table.name} checked={table.name === current} onPick={() => onPick(table.name)}>
            <Icon name="table" size={14} className="text-muted" />
            <span className="min-w-0 flex-1">
              <NameView name={displayName(tableLabel(labels, table.name), table.name)} />
            </span>
            <span dir="ltr" className="font-mono text-mono-small text-muted">
              {table.approx_rows === null ? t('builder.view') : formatNumber(table.approx_rows)}
            </span>
          </OptionRow>
        ))}
      </PanelBody>
    </Panel>
  );
}

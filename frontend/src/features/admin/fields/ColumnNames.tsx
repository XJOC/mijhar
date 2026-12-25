import { Fragment } from 'react';

import { t } from '../../../i18n';
import type { LabelIndex } from '../../builder/labels';
import type { TableInput } from './api';
import { columnNames } from './names';

/** A table's columns in a line, each name in its own direction. */
export function ColumnNames({ names, table }: { names: LabelIndex; table: TableInput }) {
  return columnNames(names, table).map((name, index) => (
    <Fragment key={table.columns[index]}>
      {index > 0 && `${t('list.comma')} `}
      <bdi>{name}</bdi>
    </Fragment>
  ));
}

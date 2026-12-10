import type { LogFacets, QuerySource, QueryStatus } from '../../../api/queryLog';
import { t } from '../../../i18n';
import { joinList } from '../../../i18n/list';
import { fill } from '../../dashboards/drill';
import { FilterChip, MenuList, MenuOption, MenuSeam } from './FilterChip';
import { SOURCES, STATUSES } from './logView';
import { sourceWord, STATUS_TONE, statusHelp, statusWord, type Tone } from './logWords';

// The status and the source take several values at once, so their menus stay open.

interface Option<T extends string> {
  value: T;
  label: string;
  runs: number | null;
  help?: string;
  tone?: Tone;
}

interface MultiFilterProps<T extends string> {
  label: string;
  /** "{count} حالات": the chip's word past two picks. */
  many: 'querylog.n_statuses' | 'querylog.n_sources';
  options: readonly Option<T>[];
  picked: readonly T[];
  onChange: (picked: T[]) => void;
  onMenu: (open: boolean) => void;
}

function chipValue<T extends string>({ options, picked, many }: Pick<MultiFilterProps<T>, 'options' | 'picked' | 'many'>): string {
  if (picked.length === 0) {
    return t('querylog.all');
  }
  if (picked.length > 2) {
    return fill(t(many), { count: String(picked.length) });
  }
  return joinList(options.filter((option) => picked.includes(option.value)).map((option) => option.label));
}

function MultiFilter<T extends string>({ label, many, options, picked, onChange, onMenu }: MultiFilterProps<T>) {
  const total = options.reduce<number | null>((sum, option) => (sum === null || option.runs === null ? null : sum + option.runs), 0);
  // The order of the options is kept, so one set of picks is always one address.
  const toggle = (value: T) => onChange(options.map((option) => option.value).filter((each) => (each === value ? !picked.includes(each) : picked.includes(each))));
  return (
    <FilterChip label={label} value={chipValue({ options, picked, many })} active={picked.length > 0} onMenu={onMenu}>
      {() => (
        <MenuList label={label}>
          <MenuOption kind="checkbox" checked={picked.length === 0} label={t('querylog.all')} runs={total} autoFocus={picked.length === 0} onClick={() => onChange([])} />
          <MenuSeam />
          {options.map((option) => (
            <MenuOption key={option.value} kind="checkbox" {...option} checked={picked.includes(option.value)} autoFocus={picked[0] === option.value} onClick={() => toggle(option.value)} />
          ))}
        </MenuList>
      )}
    </FilterChip>
  );
}

interface FacetFilterProps<T> {
  facets: LogFacets | undefined;
  picked: readonly T[];
  onChange: (picked: T[]) => void;
  onMenu: (open: boolean) => void;
}

export function StatusFilter({ facets, ...rest }: FacetFilterProps<QueryStatus>) {
  const options = STATUSES.map((status) => ({ value: status, label: statusWord(status), help: statusHelp(status), tone: STATUS_TONE[status], runs: facets?.status[status] ?? null }));
  return <MultiFilter label={t('querylog.filter.status')} many="querylog.n_statuses" options={options} {...rest} />;
}

export function SourceFilter({ facets, ...rest }: FacetFilterProps<QuerySource>) {
  const options = SOURCES.map((source) => ({ value: source, label: sourceWord(source), runs: facets?.source[source] ?? null }));
  return <MultiFilter label={t('querylog.filter.source')} many="querylog.n_sources" options={options} {...rest} />;
}

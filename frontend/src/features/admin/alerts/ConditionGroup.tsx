import { Field, inputClass } from '../../../components/form';
import { t, type MessageKey } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { shownNumber } from '../../mail/alertText';
import { columnSuggestions, groupLimit, isNumberCard, opsFor, picksFor, type AlertDraft, type CardRef } from './alertDraft';
import { Group, Hint, SegmentedField } from './GroupShell';
import type { AlertPick } from '../../../api/types';

const OP_LABEL: Record<AlertDraft['op'], MessageKey> = { gt: 'alert.op_gt', lt: 'alert.op_lt', rows: 'alert.op_rows_choice' };
const PICK_LABEL: Record<AlertPick, MessageKey> = { last: 'alert.pick_last', sum: 'alert.pick_sum', max: 'alert.pick_max', min: 'alert.pick_min' };

function opHint(draft: AlertDraft): string {
  const limit = draft.limit.trim() === '' ? t('alert.limit') : shownNumber(draft.limit.trim());
  if (draft.op === 'rows') {
    return t('alert.hint_rows');
  }
  return fill(t(draft.op === 'gt' ? 'alert.hint_gt' : 'alert.hint_lt'), { limit });
}

interface ConditionGroupProps {
  card: CardRef | null;
  draft: AlertDraft;
  onChange: (patch: Partial<AlertDraft>) => void;
}

function ColumnFields({ card, draft, onChange }: { card: CardRef; draft: AlertDraft; onChange: (patch: Partial<AlertDraft>) => void }) {
  const suggestions = columnSuggestions(card);
  return (
    <div className="grid grid-cols-2 gap-2.5">
      <Field label={t('alert.column')}>
        {(props) =>
          suggestions.length > 0 ? (
            <select {...props} value={draft.column} onChange={(event) => onChange({ column: event.target.value })} className={inputClass}>
              {!suggestions.includes(draft.column) && <option value={draft.column}>{draft.column}</option>}
              {suggestions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          ) : (
            <input {...props} dir="ltr" value={draft.column} autoComplete="off" onChange={(event) => onChange({ column: event.target.value })} className={`${inputClass} font-mono text-code`} />
          )
        }
      </Field>
      <Field label={t('alert.pick')}>
        {(props) => (
          <select {...props} value={draft.pick} onChange={(event) => onChange({ pick: event.target.value as AlertPick })} className={inputClass}>
            {picksFor(card.chart_type).map((pick) => (
              <option key={pick} value={pick}>
                {t(PICK_LABEL[pick])}
              </option>
            ))}
          </select>
        )}
      </Field>
    </div>
  );
}

/** "الشرط": which number (for a card that is not one), above or below or rows appear, and the limit. */
export function ConditionGroup({ card, draft, onChange }: ConditionGroupProps) {
  if (card === null) {
    return (
      <Group title={t('alert.group_condition')}>
        <Hint>{t('alert.choose_card_first')}</Hint>
      </Group>
    );
  }
  return (
    <Group title={t('alert.group_condition')}>
      {!isNumberCard(card.chart_type) && draft.op !== 'rows' && <ColumnFields card={card} draft={draft} onChange={onChange} />}
      <SegmentedField label={t('alert.group_condition')} value={draft.op} options={opsFor(card.chart_type)} optionLabel={(op) => t(OP_LABEL[op])} onChange={(op) => onChange({ op })} />
      {draft.op !== 'rows' && (
        <Field label={t('alert.limit')}>
          {(props) => (
            <input
              {...props}
              dir="ltr"
              inputMode="decimal"
              autoComplete="off"
              value={draft.limit}
              onChange={(event) => onChange({ limit: event.target.value })}
              onBlur={() => onChange({ limit: groupLimit(draft.limit) })}
              className={`${inputClass} text-end font-figure text-figure`}
            />
          )}
        </Field>
      )}
      <Hint>{opHint(draft)}</Hint>
    </Group>
  );
}

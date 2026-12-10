import type { OutlineCard } from '../../../api/navigation';
import type { Layout } from '../../../api/types';
import { t, type MessageKey } from '../../../i18n';
import { Mini } from '../../browse/Mini';
import { Hint, RadioTile } from './ui';
import type { IdentityDraft } from './useIdentityDraft';

/** An invented board that shows how the two shapes part their cards. */
const SAMPLE: OutlineCard[] = [
  [1, 1, 'kpi'],
  [1, 1, 'kpi'],
  [2, 1, 'progress'],
  [3, 2, 'line'],
  [1, 2, 'pie'],
];

const SHAPES: readonly { value: Layout; hint: MessageKey }[] = [
  { value: 'seamed', hint: 'identity.shape_seamed_hint' },
  { value: 'spaced', hint: 'identity.shape_spaced_hint' },
];

/** The card shape of every dashboard and browse page, saved with the identity. */
export function ShapeStep({ state }: { state: IdentityDraft }) {
  return (
    <>
      <div role="radiogroup" aria-label={t('identity.step_shape')} className="grid grid-cols-2 gap-2">
        {SHAPES.map(({ value, hint }) => (
          <RadioTile key={value} name="board-layout" checked={state.layout === value} onChoose={() => state.setLayout(value)} title={t(`layout.${value}`)} hint={t(hint)}>
            <Mini outline={SAMPLE} layout={value} />
          </RadioTile>
        ))}
      </div>
      <Hint>{t('identity.shape_hint')}</Hint>
    </>
  );
}

import { useId } from 'react';

import { t } from '../../../i18n';
import { normalizeHex } from '../../identity/colorMath';
import { ownFill } from '../../identity/derive';
import { ColorField } from './ColorField';
import { colorReport } from './stepText';
import { TokenTable } from './TokenTable';
import { Hint, Line, NextStep } from './ui';
import type { IdentityDraft } from './useIdentityDraft';

export function ColorStep({ state, onNext }: { state: IdentityDraft; onNext: (step: number) => void }) {
  const report = useId();
  const { draft, edits, verdict } = state;
  const typed = edits.primaryText === undefined ? null : normalizeHex(edits.primaryText);
  const shown = typed ?? draft.primary ?? ownFill('dark');
  const { tone, text } = colorReport(draft, verdict);
  return (
    <>
      <ColorField
        label={t('identity.color_hex')}
        pickLabel={t('identity.color_pick')}
        text={edits.primaryText ?? draft.primary ?? ownFill('dark')}
        shown={shown}
        invalid={verdict.primary !== null}
        describedBy={report}
        onType={(next) => state.typeColor('primary', next)}
        onLeave={() => state.leaveColor('primary')}
        onPick={(hex) => state.pickColor('primary', hex)}
      />
      <div id={report}>
        <Line tone={tone} live="polite">
          {text}
        </Line>
      </div>
      {verdict.primary === null && <TokenTable tokens={verdict.tokens} typed={draft.primary} />}
      <Hint>{t('identity.color_rule')}</Hint>
      <NextStep to={3} onOpen={onNext} />
    </>
  );
}

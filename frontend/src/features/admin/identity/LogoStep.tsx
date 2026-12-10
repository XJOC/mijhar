import { t } from '../../../i18n';
import type { Slot } from './draft';
import { LogoSlot } from './LogoSlot';
import { faviconLine } from './stepText';
import { Hint, Line, NextStep } from './ui';
import type { IdentityDraft } from './useIdentityDraft';

function SlotField({ slot, state }: { slot: Slot; state: IdentityDraft }) {
  const { draft, slotErrors } = state;
  const error = slotErrors[slot];
  return (
    <>
      <span className="text-label font-medium text-ink-2">
        {t(slot === 'light' ? 'identity.logo_main' : 'identity.logo_dark')}
        {slot === 'dark' && <span className="ms-1 font-normal text-muted">{t('identity.optional')}</span>}
      </span>
      <LogoSlot
        slot={slot}
        logo={draft[slot]}
        hasLight={draft.light !== null}
        hasDark={draft.dark !== null}
        refused={error !== null}
        onPick={(file) => void state.pickLogo(slot, file)}
        onRemove={() => state.dropLogo(slot)}
      />
      <div role="alert">
        {error !== null && <Line tone="bad">{draft[slot] === null ? error : `${error} ${t('identity.logo_kept')}`}</Line>}
      </div>
    </>
  );
}

/** The two slots, then what the chosen logo means for the bar and the tab. */
export function LogoStep({ state, faded, onNext }: { state: IdentityDraft; faded: boolean; onNext: (step: number) => void }) {
  const { draft } = state;
  return (
    <>
      <SlotField slot="light" state={state} />
      <SlotField slot="dark" state={state} />
      <div role="status">{faded && draft.dark === null && <Line tone="warn">{t('identity.dark_warn')}</Line>}</div>
      {draft.light !== null && <Line>{t(draft.light.wide ? 'identity.shape_wide' : 'identity.shape_square')}</Line>}
      <Line>{faviconLine(draft)}</Line>
      <Hint>{t('identity.logo_rules')}</Hint>
      <NextStep to={2} onOpen={onNext} />
    </>
  );
}

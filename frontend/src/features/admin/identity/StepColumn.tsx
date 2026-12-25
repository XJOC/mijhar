import type { Identity } from '../../../api/identity';
import { Button } from '../../../components/Button';
import { currencyName } from '../../../components/currency';
import { t } from '../../../i18n';
import { PageCredit } from '../../workspace/PageCredit';
import { ChartStep } from './ChartStep';
import { ColorStep } from './ColorStep';
import { CurrencyStep } from './CurrencyStep';
import { changed, isRestored } from './draft';
import { LogoStep } from './LogoStep';
import { NameStep } from './NameStep';
import { ShapeStep } from './ShapeStep';
import { Step, type StepState } from './Step';
import { chartsSummary, colorSummary, logoSummary, stepsDone } from './stepText';
import { Hint, STEP_TITLES } from './ui';
import type { IdentityDraft } from './useIdentityDraft';

interface StepColumnProps {
  saved: Identity;
  state: IdentityDraft;
  faded: boolean;
  /** The open step, 0 to 5; null when all are closed. */
  open: number | null;
  onOpen: (step: number | null) => void;
}

/** What each step shows in its header. */
function headers({ saved, state, open }: Pick<StepColumnProps, 'saved' | 'state' | 'open'>) {
  const { draft, layout, verdict, edits } = state;
  const dirty = changed(saved, edits);
  const done = stepsDone(draft, verdict, layout);
  const bad = [verdict.name !== null, false, verdict.primary !== null, verdict.second !== null, false, false];
  const marks = [dirty.name, dirty.logo, dirty.color, dirty.charts, dirty.shape, dirty.currency];
  const summaries = [draft.name.trim() === '' ? t('identity.no_name') : draft.name.trim(), logoSummary(draft), colorSummary(draft, verdict), chartsSummary(draft, verdict), t(`layout.${layout}`), currencyName(draft.currency)];
  return STEP_TITLES.map((title, index): StepState & { title: string; summary: string } => ({
    title: t(title),
    summary: summaries[index] ?? '',
    open: open === index,
    done: done[index] === true,
    bad: bad[index] === true,
    dirty: marks[index] === true,
  }));
}

function Reset({ state }: { state: IdentityDraft }) {
  const restored = isRestored(state.draft, state.edits);
  return (
    <div className="sticky bottom-0 mt-auto flex items-center gap-3 border-t border-seam bg-panel px-4 py-3 max-phone:static">
      <Button aria-disabled={restored} onClick={() => !restored && state.restore()} className="shrink-0 aria-disabled:cursor-default aria-disabled:border-seam aria-disabled:text-muted aria-disabled:hover:bg-transparent">
        {t('identity.reset')}
      </Button>
      <Hint>{t('identity.reset_hint')}</Hint>
    </div>
  );
}

/** The six steps, and under them the way back to Mijhar's identity. */
export function StepColumn({ saved, state, faded, open, onOpen }: StepColumnProps) {
  const bodies = [
    <NameStep key="name" name={state.draft.name} problem={state.verdict.name} onName={state.setName} onNext={onOpen} />,
    <LogoStep key="logo" state={state} faded={faded} onNext={onOpen} />,
    <ColorStep key="color" state={state} onNext={onOpen} />,
    <ChartStep key="charts" state={state} onNext={onOpen} />,
    <ShapeStep key="shape" state={state} onNext={onOpen} />,
    <CurrencyStep key="currency" currency={state.draft.currency} onCurrency={state.setCurrency} />,
  ];
  return (
    <div aria-label={t('identity.steps')} role="group" className="flex min-h-0 flex-col overflow-auto border-e border-seam bg-panel max-phone:overflow-visible max-phone:border-e-0">
      {headers({ saved, state, open }).map(({ title, summary, ...step }, index) => (
        <Step key={title} number={index + 1} title={title} summary={summary} onToggle={() => onOpen(step.open ? null : index)} {...step}>
          {bodies[index]}
        </Step>
      ))}
      <Reset state={state} />
      <PageCredit className="px-4 py-3" />
    </div>
  );
}

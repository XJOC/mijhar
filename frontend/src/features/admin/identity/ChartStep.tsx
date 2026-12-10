import { useId } from 'react';

import type { ChartMode } from '../../../api/identity';
import { useTheme } from '../../../components/theme';
import { t, type MessageKey } from '../../../i18n';
import type { Hex } from '../../identity/colorMath';
import { seriesFor } from '../../identity/series';
import { chartSlots, THEMES } from '../../identity/themeTokens';
import { ColorField } from './ColorField';
import { secondReport } from './stepText';
import { Hint, Line, quietButtonClass } from './ui';
import type { IdentityDraft } from './useIdentityDraft';

const HEIGHTS = [18, 26, 22, 32, 28, 36];

/** A drawn two-series example. */
function Example({ colors: [first, second] }: { colors: readonly Hex[] }) {
  return (
    <svg viewBox="0 0 120 40" preserveAspectRatio="none" aria-hidden="true" className="block h-10 w-full">
      {HEIGHTS.map((height, index) => (
        <g key={index}>
          <rect x={4 + index * 19} y={40 - height} width="7" height={height} rx="1.5" fill={first} />
          <rect x={12 + index * 19} y={40 - height * 0.7} width="7" height={height * 0.7} rx="1.5" fill={second} />
        </g>
      ))}
    </svg>
  );
}

const TILES: readonly { mode: ChartMode; title: MessageKey; hint: MessageKey }[] = [
  { mode: 'follow', title: 'identity.charts_follow', hint: 'identity.charts_follow_hint' },
  { mode: 'fixed', title: 'identity.charts_fixed', hint: 'identity.charts_fixed_hint' },
];

function ModeTiles({ state }: { state: IdentityDraft }) {
  const theme = useTheme();
  const { draft, verdict } = state;
  const slots = chartSlots(THEMES, theme);
  return (
    <div role="radiogroup" aria-label={t('identity.step_charts')} className="grid grid-cols-2 gap-2">
      {TILES.map(({ mode, title, hint }) => (
        <label
          key={mode}
          className={`flex cursor-pointer flex-col gap-1.5 rounded-md border p-3 transition-colors duration-150 ease-standard has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent ${
            draft.mode === mode ? 'border-accent bg-accent-wash shadow-[inset_0_0_0_1px_var(--color-accent)]' : 'border-seam bg-bg hover:border-seam-strong'
          }`}
        >
          <input type="radio" name="chart-mode" checked={draft.mode === mode} onChange={() => state.setMode(mode)} className="sr-only" />
          <span className="text-label font-medium">{t(title)}</span>
          <span className="text-label-small text-muted">{t(hint)}</span>
          <span className="mt-auto">
            <Example colors={seriesFor(theme, mode, verdict.tokens, verdict.fills, slots)} />
          </span>
        </label>
      ))}
    </div>
  );
}

function SecondColor({ state }: { state: IdentityDraft }) {
  const report = useId();
  const { draft, edits, verdict } = state;
  const line = secondReport(draft, verdict);
  const text = edits.secondText ?? draft.second ?? '';
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-label font-medium text-ink-2">
        {t('identity.second')}
        <span className="ms-1 font-normal text-muted">{t('identity.optional')}</span>
      </span>
      <ColorField
        label={t('identity.second_hex')}
        pickLabel={t('identity.second_pick')}
        text={text}
        shown={draft.second}
        placeholder="#B8862B"
        invalid={verdict.second !== null}
        describedBy={report}
        onType={(next) => state.typeColor('second', next)}
        onLeave={() => state.leaveColor('second')}
        onPick={(hex) => state.pickColor('second', hex)}
      >
        {(draft.second !== null || text !== '') && (
          <button type="button" onClick={state.clearSecond} className={quietButtonClass}>
            {t('identity.second_remove')}
          </button>
        )}
      </ColorField>
      <div id={report} aria-live="polite">
        {line !== null && (
          <Line tone={line.tone}>
            {line.text}
            {line.shades.map((shade) => (
              <span key={shade} className="ms-2 inline-flex items-center gap-1.5 align-middle">
                <span aria-hidden="true" style={{ background: shade }} className="size-3.5 rounded-hair" />
                <span dir="ltr" className="font-mono text-mono-small">
                  {shade}
                </span>
              </span>
            ))}
          </Line>
        )}
      </div>
    </div>
  );
}

export function ChartStep({ state }: { state: IdentityDraft }) {
  return (
    <>
      <ModeTiles state={state} />
      {state.draft.mode === 'follow' && <SecondColor state={state} />}
      <Hint>{t('identity.charts_rule')}</Hint>
    </>
  );
}

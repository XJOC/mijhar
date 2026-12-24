import type { ReactNode } from 'react';

import type { IdentityTokens } from '../../../api/identity';
import { t, type MessageKey } from '../../../i18n';
import { contrast, type Hex } from '../../identity/colorMath';
import { worstGround, type Themed, type ThemeName } from '../../identity/derive';
import { THEMES } from '../../identity/themeTokens';

const COLUMNS: readonly ThemeName[] = ['dark', 'light'];

/** Mijhar's hand-tuned tokens, as tokens.css has them. */
function own(theme: ThemeName): IdentityTokens {
  const read = (name: string) => (THEMES[theme][name] ?? '').toUpperCase();
  return { accent: read('--color-accent'), accent_text: read('--color-accent-text'), on_accent: read('--color-on-accent') };
}

function Chip({ hex, children }: { hex: Hex; children?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {children ?? <span aria-hidden="true" style={{ background: hex }} className="size-3.5 shrink-0 rounded-hair shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--color-ink)_18%,transparent)]" />}
      <span dir="ltr" className="font-mono text-mono-small">
        {hex}
      </span>
    </span>
  );
}

function Ratio({ of, against, moved = false }: { of: Hex; against: Hex; moved?: boolean }) {
  return (
    <span className="mt-0.5 flex items-center gap-1 text-muted">
      <span dir="ltr" className="font-figure text-figure-small">{`${contrast(of, against).toFixed(1)}:1`}</span>
      {moved && <span className="rounded-xs border border-seam-strong px-1.25 text-ink-2">{t('identity.moved')}</span>}
    </span>
  );
}

function Row({ title, use, cell }: { title: MessageKey; use: MessageKey; cell: (theme: ThemeName) => ReactNode }) {
  return (
    <tr>
      <th scope="row" className="border-t border-seam py-1.75 pe-2 text-start font-normal text-ink-2">
        {t(title)}
        <span className="block text-muted">{t(use)}</span>
      </th>
      {COLUMNS.map((theme) => (
        <td key={theme} className="border-t border-seam py-1.75 align-middle">
          {cell(theme)}
        </td>
      ))}
    </tr>
  );
}

/** The shades each theme takes from the brand colour, with their contrast. `tokens` null is Mijhar's colour. */
export function TokenTable({ tokens, typed }: { tokens: Themed<IdentityTokens> | null; typed: Hex | null }) {
  const of = (theme: ThemeName) => tokens?.[theme] ?? own(theme);
  return (
    <table aria-label={t('identity.tokens')} className="w-full border-collapse text-label-small">
      <thead>
        <tr>
          <td />
          {COLUMNS.map((theme) => (
            <th key={theme} scope="col" className="pb-1.5 text-start font-medium text-muted">
              {t(theme === 'dark' ? 'theme.dark' : 'theme.light')}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        <Row
          title="identity.token_fill"
          use="identity.token_fill_use"
          cell={(theme) => (
            <>
              <Chip hex={of(theme).accent} />
              <Ratio of={of(theme).accent} against={worstGround(theme)} moved={tokens !== null && of(theme).accent !== typed} />
            </>
          )}
        />
        <Row
          title="identity.token_text"
          use="identity.token_text_use"
          cell={(theme) => (
            <>
              <Chip hex={of(theme).accent_text} />
              <Ratio of={of(theme).accent_text} against={worstGround(theme)} />
            </>
          )}
        />
        <Row
          title="identity.token_on"
          use="identity.token_on_use"
          cell={(theme) => (
            <>
              <Chip hex={of(theme).on_accent}>
                <span style={{ background: of(theme).accent, color: of(theme).on_accent }} className="grid h-5 place-items-center rounded-hair px-1.5 font-semibold">
                  {t('action.save')}
                </span>
              </Chip>
              <Ratio of={of(theme).on_accent} against={of(theme).accent} />
            </>
          )}
        />
      </tbody>
    </table>
  );
}

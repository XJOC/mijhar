import type { Layout } from '../../../api/types';
import { DraftCurrency } from '../../../components/Amount';
import { buttonClass } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';
import { authButtonClass } from '../../auth/authUi';
import { BrandGlyph, BrandLockup } from '../../identity/BrandLockup';
import { displayName, isMijhar, logoFor, type BrandParts } from '../../identity/brand';
import type { ThemeName } from '../../identity/derive';
import { seriesFor } from '../../identity/series';
import { chartSlots, THEMES } from '../../identity/themeTokens';
import type { Draft, Verdict } from './draft';
import { PreviewBoard } from './PreviewBoard';
import { themeStyle } from './themeStyle';

export type PreviewView = 'board' | 'login';

interface FrameProps {
  theme: ThemeName;
  view: PreviewView;
  draft: Draft;
  layout: Layout;
  verdict: Verdict;
  /** The letter in the sample bar's avatar. */
  initial: string;
}

function partsOf(draft: Draft, theme: ThemeName): BrandParts {
  const name = draft.name.trim();
  return {
    name: name === '' ? t('identity.no_name') : displayName(name),
    logo: logoFor({ light: draft.light, dark: draft.dark }, theme),
    mark: isMijhar(name, draft.primary, draft.light !== null),
  };
}

/** The tab icon by the server's rule: Mijhar's mark, the square logo, else the letter in the light theme's colour. */
function TabIcon({ draft, verdict }: Pick<FrameProps, 'draft' | 'verdict'>) {
  if (isMijhar(draft.name.trim(), draft.primary, draft.light !== null)) {
    return <BrandGlyph size={16} />;
  }
  if (draft.light !== null && !draft.light.wide) {
    return <img src={draft.light.url} alt="" className="size-4 shrink-0 object-contain" />;
  }
  return (
    <span style={themeStyle('light', verdict.tokens)} className="grid size-4 shrink-0 place-items-center rounded-hair bg-accent text-label-small leading-none font-semibold text-on-accent">
      {[...draft.name.trim()][0] ?? ''}
    </span>
  );
}

function Tab({ draft, verdict, name }: Pick<FrameProps, 'draft' | 'verdict'> & { name: string }) {
  return (
    <div className="flex h-8.5 items-end bg-[color-mix(in_oklab,var(--color-bg)_70%,var(--color-seam))] px-2">
      <div className="flex h-7 w-[min(220px,70%)] items-center gap-2 rounded-ss-md rounded-se-md bg-bg ps-2.5 pe-2 text-label-small">
        <TabIcon draft={draft} verdict={verdict} />
        <span className="min-w-0 flex-1 truncate">{name}</span>
        <Icon name="close" size={12} className="shrink-0 text-muted" />
      </div>
    </div>
  );
}

function Login({ parts }: { parts: BrandParts }) {
  return (
    <div className="flex min-h-105 flex-col items-center justify-center gap-4 p-6">
      <div className="flex w-full max-w-75 flex-col gap-4 rounded-sheet bg-panel p-5">
        <div className="flex min-w-0 items-center text-headline font-semibold">
          <BrandLockup parts={parts} size="login" />
        </div>
        <span className={authButtonClass}>{t('login.submit')}</span>
      </div>
      <p className="text-label-small text-muted">{t('workspace.credit')}</p>
    </div>
  );
}

function Board({ parts, initial, theme, draft, layout, verdict }: FrameProps & { parts: BrandParts }) {
  const series = seriesFor(theme, draft.mode, verdict.tokens, verdict.fills, chartSlots(THEMES, theme));
  return (
    <>
      <div className="flex h-12 items-center gap-2.5 px-3">
        <span className="flex min-w-0 items-center text-title font-semibold">
          <BrandLockup parts={parts} size="bar" />
        </span>
        <span aria-hidden="true" className="ms-auto grid size-6.5 shrink-0 place-items-center rounded-full border border-seam bg-panel-2 text-label-small font-semibold">
          {initial}
        </span>
      </div>
      {/* Joined cells are parts of one sheet; cards stand on the frame's ground. */}
      <div className={`px-3.5 pt-3 ${layout === 'seamed' ? 'bg-panel' : ''}`}>
        <div className="mb-3 flex items-center gap-2">
          <span className="text-title font-bold">{t('identity.sample_title')}</span>
          <span className="inline-flex h-5.5 items-center rounded-xs border border-seam-strong px-2 text-label-small whitespace-nowrap text-muted">{t('identity.sample_tag')}</span>
        </div>
        <DraftCurrency value={draft.currency}><PreviewBoard series={series} layout={layout} /></DraftCurrency>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 text-label">
          <span className="text-label-small text-muted">{t('identity.sample_caption')}</span>
          <span className={buttonClass('primary')}>{t('identity.sample_button')}</span>
          <span className="text-accent-text">{t('identity.sample_link')}</span>
        </div>
      </div>
      <div className="flex justify-between gap-3 border-t border-seam px-3.5 pt-2 pb-2.5 text-label-small text-muted">
        <span>{t('identity.sample_foot')}</span>
        <span>{t('workspace.credit')}</span>
      </div>
    </>
  );
}

/** One theme of the product as it would look: its tab, then the board or the sign-in page. */
export function PreviewFrame(props: FrameProps) {
  const { theme, view, draft, verdict } = props;
  const parts = partsOf(draft, theme);
  return (
    <div style={themeStyle(theme, verdict.tokens)} className="overflow-hidden rounded-md border border-seam-strong bg-bg text-ink">
      <Tab draft={draft} verdict={verdict} name={parts.name} />
      {view === 'login' ? <Login parts={parts} /> : <Board {...props} parts={parts} />}
    </div>
  );
}

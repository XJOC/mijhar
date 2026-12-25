import type { Identity } from '../../api/identity';
import { setCurrency } from '../../components/currency';
import { refreshChartLooks } from '../dashboards/charts/theme';
import { displayName, tabIconHref } from './brand';
import { FIXED_SERIES, identityCss, type Series } from './identityStyle';

const STYLE_ID = 'identity-tokens';

function setTabIcon(href: string): void {
  const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]') ?? document.head.appendChild(document.createElement('link'));
  link.rel = 'icon';
  // The server names the type of what it wrote; a new address may be of another.
  link.removeAttribute('type');
  link.setAttribute('href', href);
}

/** Replaces the server's style element, or removes it for Mijhar's own identity, and has charts read again. */
function paint(identity: Identity, series: Series): void {
  const css = identityCss(identity.tokens, series);
  document.getElementById(STYLE_ID)?.remove();
  if (css !== '') {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = css;
    // Last in the head, after the bundle's stylesheet, so it wins.
    document.head.append(style);
  }
  refreshChartLooks();
}

let latest: Identity | null = null;

/** The tab's title and icon, and the colours of both themes, as `identity` has them. */
export function applyIdentity(identity: Identity): void {
  latest = identity;
  setCurrency(identity.currency);
  document.title = displayName(identity.product_name);
  setTabIcon(tabIconHref(identity));
  paint(identity, identity.chart_mode === 'fixed' ? FIXED_SERIES : null);
  // A client's colours move the series too, which takes the colour maths: loaded only then.
  if (identity.chart_mode === 'follow' && (identity.primary_color !== null || identity.second_color !== null)) {
    void import('./brandSeries').then(
      ({ savedSeries }) => {
        if (latest === identity) {
          paint(identity, savedSeries(identity));
        }
      },
      // The chunk did not arrive: charts keep the accent and the fixed slots.
      () => undefined,
    );
  }
}

const HANDOFF_CLASS = 'identity-handoff';
// Past the longer of the two: the mark's 360ms rise and the 240ms cross-fade.
const HANDOFF_MS = 500;

/** The screen's one authored motion, after a save: the new mark rises and the accent fills cross-fade. */
export function playHandOff(): void {
  const root = document.documentElement;
  root.classList.add(HANDOFF_CLASS);
  window.setTimeout(() => root.classList.remove(HANDOFF_CLASS), HANDOFF_MS);
}

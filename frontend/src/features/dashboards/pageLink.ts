import { showToast } from '../../components/toast';
import { t } from '../../i18n';

/** Copies the page's address, which already holds the filters and the view, so it leads to what is on the screen. */
export async function copyPageLink() {
  try {
    await navigator.clipboard.writeText(window.location.href);
    showToast({ text: t('dashboard.link_copied') });
  } catch {
    // No clipboard without https, or the browser refused.
    showToast({ text: t('share.copy_failed') });
  }
}

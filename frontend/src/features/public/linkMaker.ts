import type { PublicLink } from '../../api/types';
import { t } from '../../i18n';

/** Who made a link, in words. An installation's first account is created from the command line, without a name. */
export const madeBy = (link: PublicLink) => link.created_by_name || t('share.nameless');

import { apiSend } from '../../../api/client';
import type { SignInSettings, SignInUpdate } from '../../../api/types';
import type { MessageKey } from '../../../i18n';

// The server's limits (routes/admin/sign_in.rs), run before sending so a typing
// mistake is shown under its field. The server checks them again.
const MAX_DOMAINS = 50;
const MAX_NAME_LENGTH = 253;
const MAX_LABEL_LENGTH = 63;

/** Both settings go together; the one that is not being changed goes as it was saved. */
export function saveSignIn(body: SignInUpdate) {
  return apiSend<SignInSettings>('PUT', '/admin/sign-in', body);
}

/** One per line, and commas, spaces and semicolons split too. Lowercase, no leading @, each once, in the order typed. */
export function parseDomains(text: string): string[] {
  const entries = text
    .split(/[\s,;]+/)
    .map((entry) => entry.replace(/^@+/, '').toLowerCase())
    .filter((entry) => entry !== '');
  return [...new Set(entries)];
}

function isLabel(label: string): boolean {
  return label.length >= 1 && label.length <= MAX_LABEL_LENGTH && /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(label);
}

/** A dotted ASCII name: anything else (a scheme, a path, a star, an @, a non-ASCII letter) would match no address. */
export function isDomainName(name: string): boolean {
  const labels = name.split('.');
  return name.length <= MAX_NAME_LENGTH && labels.length >= 2 && labels.every(isLabel);
}

/** What is wrong with the domains typed. An empty list means no restriction, but never accounts for just anyone. */
export function domainsError(domains: readonly string[], autoCreate: boolean): MessageKey | undefined {
  if (domains.length > MAX_DOMAINS) return 'signin.domains_many';
  if (!domains.every(isDomainName)) return 'signin.domain_invalid';
  return autoCreate && domains.length === 0 ? 'signin.domains_needed' : undefined;
}

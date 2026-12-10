import type { SignInSettings, SignInUpdate } from '../../../api/types';
import type { MessageKey } from '../../../i18n';

// The server's limits (routes/admin/sign_in.rs), run before sending so a typing
// mistake is shown under its field. The server checks them again.
const MAX_DOMAINS = 50;
const MAX_NAME_LENGTH = 253;
const MAX_LABEL_LENGTH = 63;

export interface SignInDraft {
  /** The textarea: one domain on each line. */
  text: string;
  autoCreate: boolean;
}

export function draftOf(settings: SignInSettings): SignInDraft {
  return { text: settings.domains.join('\n'), autoCreate: settings.auto_create };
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

export interface SignInErrors {
  domains?: MessageKey;
  autoCreate?: MessageKey;
}

/** The domains the save would leave in force: the server file's when it sets them, else the ones typed. */
function listed(draft: SignInDraft, settings: SignInSettings): string[] {
  return settings.domains_from_env ? settings.domains : parseDomains(draft.text);
}

export function validateSignIn(draft: SignInDraft, settings: SignInSettings): SignInErrors {
  const errors: SignInErrors = {};
  const domains = listed(draft, settings);
  if (!settings.domains_from_env) {
    if (domains.length > MAX_DOMAINS) {
      errors.domains = 'signin.domains_many';
    } else if (!domains.every(isDomainName)) {
      errors.domains = 'signin.domain_invalid';
    }
  }
  // Never "any domain": the server refuses this pair too, and checks it again at each sign-in.
  if (draft.autoCreate && domains.length === 0) {
    errors.autoCreate = 'signin.needs_domains';
  }
  return errors;
}

/** The request body, or null while something is wrong. */
export function toUpdate(draft: SignInDraft, settings: SignInSettings): SignInUpdate | null {
  const errors = validateSignIn(draft, settings);
  if (errors.domains !== undefined || errors.autoCreate !== undefined) {
    return null;
  }
  return { auto_create: draft.autoCreate, domains: listed(draft, settings) };
}

/** Whether saving would change anything: the lists are compared as lists, not as the text typed. */
export function isChanged(draft: SignInDraft, settings: SignInSettings): boolean {
  if (draft.autoCreate !== settings.auto_create) {
    return true;
  }
  if (settings.domains_from_env) {
    return false;
  }
  const typed = [...parseDomains(draft.text)].sort();
  const saved = [...settings.domains].sort();
  return typed.length !== saved.length || typed.some((domain, index) => domain !== saved[index]);
}

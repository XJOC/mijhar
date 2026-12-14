/** GET and PUT /admin/sign-in: who may sign in with the identity provider. */
export interface SignInSettings {
  /** A first sign-in makes the account. */
  auto_create: boolean;
  /** The list in force: the server file's when `domains_from_env`, else the saved one. */
  domains: string[];
  domains_from_env: boolean;
  /** The server has the provider's client id and secret. */
  oidc_configured: boolean;
  /** Server policy, read-only. No issuer URL or client credentials are returned. */
  oidc_google: boolean;
  password_enabled: boolean;
  provider_from_env: boolean;
  google_verified: boolean;
  has_password: boolean;
  callback_url: string;
}

/** PUT /admin/sign-in. `domains` is checked but not kept while `domains_from_env`. */
export type SignInUpdate = Pick<SignInSettings, 'auto_create' | 'domains'>;

export type GooglePolicyAction = 'require_google' | 'allow_password' | 'disconnect';

export type GoogleChange =
  | { action: 'connect'; client_id: string; client_secret: string }
  | { action: GooglePolicyAction };

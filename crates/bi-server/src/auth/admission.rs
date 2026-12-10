//! Who may sign in with the identity provider, and whether a first sign-in
//! makes the account. It is read again at every sign-in, so a change on the
//! settings screen takes effect on the next one and needs no restart.

use bi_store::StoreError;
use bi_store::repos::settings::{self, SignInSettings};
use sqlx::SqlitePool;

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct SignInRules {
    /// Lowercase, sorted, without repeats. Empty means any domain may sign in
    /// when the person has an account, and nobody gets one made.
    pub domains: Vec<String>,
    /// The list is the one in `ALLOWED_EMAIL_DOMAINS`, so the screen shows it
    /// and leaves it alone.
    pub from_env: bool,
    /// A person who has no account gets one at their first sign-in.
    pub auto_create: bool,
}

impl SignInRules {
    /// The environment's list wins when it is set, so there is one effective
    /// list however an install was set up.
    pub fn new(env_domains: &[String], stored: SignInSettings) -> Self {
        let from_env = !env_domains.is_empty();
        let mut domains = if from_env {
            env_domains.to_vec()
        } else {
            stored.domains
        };
        domains.sort();
        domains.dedup();
        Self {
            domains,
            from_env,
            auto_create: stored.auto_create,
        }
    }

    pub async fn load(pool: &SqlitePool, env_domains: &[String]) -> Result<Self, StoreError> {
        Ok(Self::new(env_domains, settings::sign_in(pool).await?))
    }

    /// The switch and a list together. An empty list is never "any domain":
    /// the screen refuses that pair, and this holds when it still gets here,
    /// such as after the environment's list was taken out.
    pub fn may_create(&self) -> bool {
        self.auto_create && !self.domains.is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support;

    fn domains(list: &[&str]) -> Vec<String> {
        list.iter().map(|domain| (*domain).to_owned()).collect()
    }

    fn stored(list: &[&str], auto_create: bool) -> SignInSettings {
        SignInSettings {
            domains: domains(list),
            auto_create,
        }
    }

    #[test]
    fn the_environment_list_wins_and_is_marked() {
        let rules = SignInRules::new(&domains(&["env.com"]), stored(&["screen.com"], true));
        assert_eq!(rules.domains, ["env.com"]);
        assert!(rules.from_env && rules.auto_create);
    }

    #[test]
    fn without_one_the_screen_list_is_used_sorted_and_without_repeats() {
        let rules = SignInRules::new(&[], stored(&["b.com", "a.org", "b.com"], false));
        assert_eq!(rules.domains, ["a.org", "b.com"]);
        assert!(!rules.from_env && !rules.auto_create);
    }

    #[test]
    fn creating_needs_the_switch_and_a_domain() {
        let cases = [
            (stored(&["x.com"], true), true),
            (stored(&["x.com"], false), false),
            (stored(&[], true), false),
            (stored(&[], false), false),
        ];
        for (settings, expected) in cases {
            let rules = SignInRules::new(&[], settings);
            assert_eq!(rules.may_create(), expected, "{rules:?}");
        }
        // The switch on with the environment's list gone is the same refusal.
        assert!(!SignInRules::new(&[], stored(&[], true)).may_create());
        assert!(SignInRules::new(&domains(&["x.com"]), stored(&[], true)).may_create());
    }

    #[tokio::test]
    async fn load_reads_what_the_screen_saved() {
        let (_dir, state) = test_support::state().await.unwrap();
        let none = SignInRules::load(&state.pool, &[]).await.unwrap();
        assert_eq!(none, SignInRules::default());
        settings::set_sign_in(&state.pool, &stored(&["x.com"], true))
            .await
            .unwrap();
        let rules = SignInRules::load(&state.pool, &[]).await.unwrap();
        assert!(rules.may_create() && !rules.from_env);
        let over = SignInRules::load(&state.pool, &domains(&["env.com"]))
            .await
            .unwrap();
        assert_eq!(over.domains, ["env.com"]);
    }
}

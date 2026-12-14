use std::collections::HashMap;

use super::*;

fn config_from(pairs: &[(&'static str, &str)]) -> Result<Config, ConfigError> {
    let vars: HashMap<&'static str, String> = pairs
        .iter()
        .map(|(name, value)| (*name, (*value).to_owned()))
        .collect();
    Config::from_vars(|name| Ok(vars.get(name).cloned()))
}

#[test]
fn defaults_need_no_variables() {
    let config = config_from(&[]).unwrap();
    assert!(config.bind_addr.ip().is_loopback());
    assert_eq!(config.public_origin(), "http://localhost:8080");
    assert!(config.oidc.is_none());
    assert!(config.allowed_email_domains.is_empty());
    assert_eq!(config.max_concurrent_queries, DEFAULT_MAX_QUERIES);
}

const KEY: &str = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";

#[test]
fn the_secret_key_is_optional_but_must_be_well_formed() {
    assert!(config_from(&[]).unwrap().secret_key.is_none());
    assert!(
        config_from(&[(SECRET_KEY_VAR, KEY)])
            .unwrap()
            .secret_key
            .is_some()
    );
    for raw in [
        "short",
        &KEY[1..],
        &format!("{KEY}0"),
        &KEY.replace('0', "z"),
    ] {
        let err = config_from(&[(SECRET_KEY_VAR, raw)]).unwrap_err();
        assert!(matches!(err, ConfigError::Invalid { name, .. } if name == SECRET_KEY_VAR));
        // The message names the variable and never what was typed.
        assert!(err.to_string().contains(SECRET_KEY_VAR));
        assert!(!err.to_string().contains(raw), "{raw}");
    }
}

#[test]
fn mail_is_off_without_a_url_and_the_offset_defaults_to_utc() {
    let config = config_from(&[]).unwrap();
    assert!(config.mail.is_none());
    assert_eq!(config.utc_offset.label(), "+00:00");
}

#[test]
fn the_mail_variables_make_one_group() {
    let config = config_from(&[
        (SMTP_URL_VAR, "smtps://mail.example.com"),
        (SMTP_USER_VAR, "reports"),
        (SMTP_PASSWORD_VAR, "pa55-marker"),
        (FROM_VAR, "reports@example.com"),
        (UTC_OFFSET_VAR, "+03:00"),
    ])
    .unwrap();
    assert_eq!(config.utc_offset.label(), "+03:00");
    let mail = config.mail.as_ref().unwrap();
    assert_eq!(mail.host, "mail.example.com");
    assert!(!format!("{config:?}").contains("pa55-marker"));

    // The sender is required once there is a URL.
    let err = config_from(&[(SMTP_URL_VAR, "smtps://mail.example.com")]).unwrap_err();
    assert!(err.to_string().contains(FROM_VAR), "{err}");
    let err = config_from(&[(UTC_OFFSET_VAR, "3")]).unwrap_err();
    assert!(matches!(err, ConfigError::Invalid { name, .. } if name == UTC_OFFSET_VAR));
}

#[test]
fn concurrent_queries_must_be_above_zero() {
    for raw in ["0", "-1", "four"] {
        let err = config_from(&[(MAX_QUERIES_VAR, raw)]).unwrap_err();
        assert!(matches!(err, ConfigError::Invalid { name, .. } if name == MAX_QUERIES_VAR));
    }
    let config = config_from(&[(MAX_QUERIES_VAR, "8")]).unwrap();
    assert_eq!(config.max_concurrent_queries, 8);
}

#[test]
fn rejects_an_address_without_a_port() {
    let err = config_from(&[(BIND_ADDR_VAR, "127.0.0.1")]).unwrap_err();
    assert!(matches!(err, ConfigError::Invalid { name, .. } if name == BIND_ADDR_VAR));
}

#[test]
fn public_url_must_be_a_bare_origin() {
    for raw in [
        "https://bi.example.com/app",
        "ftp://bi.example.com",
        "https://bi.example.com/?a=1",
        "not a url",
    ] {
        assert!(
            config_from(&[(PUBLIC_URL_VAR, raw)]).is_err(),
            "{raw} should be rejected"
        );
    }
    let config = config_from(&[(PUBLIC_URL_VAR, "https://bi.example.com/")]).unwrap();
    assert_eq!(config.public_origin(), "https://bi.example.com");
}

#[test]
fn oidc_needs_both_client_id_and_secret() {
    let err = config_from(&[(OIDC_CLIENT_ID_VAR, "id")]).unwrap_err();
    assert!(matches!(err, ConfigError::Incomplete(..)));

    let config = config_from(&[
        (OIDC_CLIENT_ID_VAR, "id"),
        (OIDC_CLIENT_SECRET_VAR, "s3cret"),
    ])
    .unwrap();
    let oidc = config.oidc.unwrap();
    assert_eq!(oidc.issuer.as_str(), DEFAULT_OIDC_ISSUER);
    assert!(!format!("{oidc:?}").contains("s3cret"));
}

#[test]
fn email_domains_are_normalised() {
    let config = config_from(&[(ALLOWED_DOMAINS_VAR, " X.com, @y.org ,,")]).unwrap();
    assert_eq!(config.allowed_email_domains, ["x.com", "y.org"]);
}

#[test]
fn a_mistyped_domain_stays_in_the_list_instead_of_emptying_it() {
    // Dropped, it would leave an empty list, which lets every domain in.
    let config = config_from(&[(ALLOWED_DOMAINS_VAR, "examplecom, https://x.org")]).unwrap();
    assert_eq!(
        config.allowed_email_domains,
        ["examplecom", "https://x.org"]
    );
    assert_eq!(normalize_domain(" @X.Com "), "x.com");
}

#[test]
fn oidc_only_requires_an_explicit_value_and_configured_provider() {
    let options = [
        (OIDC_CLIENT_ID_VAR, "app"),
        (OIDC_CLIENT_SECRET_VAR, "local-test"),
    ];
    assert!(config_from(&[]).unwrap().password_enabled());
    assert!(config_from(&options).unwrap().password_enabled());
    assert!(
        config_from(&[(OIDC_ONLY_VAR, "false")])
            .unwrap()
            .password_enabled()
    );
    for value in ["true", "yes", "1", "typo"] {
        let result = config_from(&[(OIDC_ONLY_VAR, value)]);
        assert!(matches!(
            result,
            Err(ConfigError::Invalid {
                name: OIDC_ONLY_VAR,
                ..
            })
        ));
    }
    let result = config_from(&[options[0], options[1], (OIDC_ONLY_VAR, "true")]);
    if cfg!(feature = "dev-login") {
        assert!(result.is_err());
    } else {
        assert!(!result.unwrap().password_enabled());
    }
}

use super::*;

fn sample() -> OriginInput<'static> {
    OriginInput {
        project_id: 17,
        source_revision: 3,
        kind: "mysql",
        db_name: "مبيعات",
        env_url_key: "SOURCE_A",
        value: "mysql://test:generated_secret@one.invalid/data?mode=a",
    }
}

#[test]
fn only_the_original_source_and_key_verify() {
    let key = SecretKey([1; KEY_LEN]);
    let input = sample();
    let tag = key.origin_tag(&input).unwrap();
    assert!(key.verify_origin(&input, &tag));
    assert!(!SecretKey([2; KEY_LEN]).verify_origin(&input, &tag));
    for changed in [
        OriginInput {
            project_id: 18,
            ..input
        },
        OriginInput {
            source_revision: 4,
            ..input
        },
        OriginInput {
            kind: "postgres",
            ..input
        },
        OriginInput {
            db_name: "مبيعات ",
            ..input
        },
        OriginInput {
            env_url_key: "SOURCE_B",
            ..input
        },
    ] {
        assert!(!key.verify_origin(&changed, &tag));
    }
    for value in [
        input.value.replace("generated_secret", "other"),
        input.value.replace("one.invalid", "two.invalid"),
        input.value.replace("mode=a", "mode=b"),
    ] {
        assert!(!key.verify_origin(
            &OriginInput {
                value: &value,
                ..input
            },
            &tag
        ));
    }
}

#[test]
fn adjacent_fields_cannot_exchange_bytes() {
    let key = SecretKey([2; KEY_LEN]);
    let input = OriginInput {
        db_name: "data",
        ..sample()
    };
    let tag = key.origin_tag(&input).unwrap();
    let shifted = OriginInput {
        db_name: "dataS",
        env_url_key: "OURCE_A",
        ..input
    };
    assert!(!key.verify_origin(&shifted, &tag));
}

#[test]
fn fresh_nonce_and_only_an_empty_message_tag() {
    let key = SecretKey([3; KEY_LEN]);
    let input = sample();
    let first: [u8; 28] = key.origin_tag(&input).unwrap();
    let second = key.origin_tag(&input).unwrap();
    assert!(first[..NONCE_LEN] != second[..NONCE_LEN]);
    assert!(key.verify_origin(&input, &second));
    assert!(
        !first
            .windows(b"generated_secret".len())
            .any(|w| w == b"generated_secret")
    );
    for index in 0..first.len() {
        let mut damaged = first;
        damaged[index] ^= 1;
        assert!(!key.verify_origin(&input, &damaged));
    }
    for len in 0..first.len() {
        assert!(!key.verify_origin(&input, &first[..len]));
    }
    let mut extended = first.to_vec();
    extended.push(0);
    assert!(!key.verify_origin(&input, &extended));
}

#[test]
fn empty_and_oversized_fields_fail_closed() {
    let key = SecretKey([4; KEY_LEN]);
    let maximum = "س".repeat(32 * 1024);
    let input = OriginInput {
        value: &maximum,
        ..sample()
    };
    let tag = key.origin_tag(&input).unwrap();
    assert!(key.verify_origin(&input, &tag));
    let oversized = format!("{maximum}x");
    for field in ["", oversized.as_str()] {
        for invalid in [
            OriginInput {
                kind: field,
                ..input
            },
            OriginInput {
                db_name: field,
                ..input
            },
            OriginInput {
                env_url_key: field,
                ..input
            },
            OriginInput {
                value: field,
                ..input
            },
        ] {
            assert!(matches!(key.origin_tag(&invalid), Err(SecretError::Seal)));
            assert!(!key.verify_origin(&invalid, &tag));
        }
    }
}

#[test]
fn empty_password_and_google_seals_are_separate_domains() {
    let key = SecretKey([5; KEY_LEN]);
    let input = sample();
    let tag = key.origin_tag(&input).unwrap();
    assert!(key.open(&SealedPassword::new(tag.to_vec())).is_err());
    assert!(key.open_google(&hex::encode(&tag)).is_err());
    let password = key.seal("").unwrap();
    let google = hex::decode(&key.seal_google("").unwrap()).unwrap();
    assert!(!key.verify_origin(&input, password.as_bytes()));
    assert!(!key.verify_origin(&input, &google));
}

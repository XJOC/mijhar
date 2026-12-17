use super::send::{Delivery, deliver};
use super::*;
use crate::log_capture::Capture;
use crate::mail::config::{Login, Security, SmtpPassword};
use crate::test_support::smtp::{Behaviour, FakeSmtp};

fn content() -> Content {
    Content {
        subject: "تنبيه: الطلبات الملغاة اليوم 53".to_owned(),
        text: "plain-marker 53".to_owned(),
        html: "<p>html-marker 53</p>".to_owned(),
        unsubscribe_url: "https://bi.example.com/alerts/7/leave".to_owned(),
    }
}

fn target(id: i64, email: &str) -> Target {
    Target {
        user_id: id,
        name: format!("User {id}"),
        email: email.to_owned(),
    }
}

fn refusing(address: &str, times: u32) -> Behaviour {
    Behaviour {
        refuse: [(address.to_owned(), times)].into(),
        ..Behaviour::default()
    }
}

fn with_login(user: &str, password: &str) -> Behaviour {
    Behaviour {
        login: Some((user.to_owned(), password.to_owned())),
        ..Behaviour::default()
    }
}

#[tokio::test]
async fn a_batch_uses_one_connection_and_each_message_names_only_its_recipient() {
    let smtp = FakeSmtp::start(Behaviour::default()).await.unwrap();
    let targets = [
        target(1, "a@x.com"),
        target(2, "b@x.com"),
        target(3, "c@x.com"),
    ];
    let delivery = deliver(&smtp.config(), &targets, &content()).await.unwrap();
    assert_eq!(
        delivery,
        Delivery {
            sent: 3,
            rejected: vec![]
        }
    );
    assert_eq!(smtp.connections(), 1);

    let messages = smtp.messages();
    assert_eq!(messages.len(), 3);
    for (message, expected) in messages.iter().zip(["a@x.com", "b@x.com", "c@x.com"]) {
        assert_eq!(message.to, [expected]);
        assert_eq!(message.from, "reports@example.com");
        let to_lines: Vec<_> = message
            .data
            .lines()
            .filter(|line| line.to_ascii_lowercase().starts_with("to:"))
            .collect();
        assert_eq!(to_lines.len(), 1, "{}", message.data);
        assert!(to_lines[0].contains(expected), "{to_lines:?}");
        for other in ["a@x.com", "b@x.com", "c@x.com"] {
            assert_eq!(message.data.contains(other), other == expected, "{other}");
        }
    }
}

#[tokio::test]
async fn a_message_is_text_and_html_with_an_encoded_subject_and_the_leave_header() {
    let smtp = FakeSmtp::start(Behaviour::default()).await.unwrap();
    deliver(&smtp.config(), &[target(1, "a@x.com")], &content())
        .await
        .unwrap();
    let message = &smtp.messages()[0];
    let data = &message.data;
    assert_eq!(message.part("text/plain").trim(), "plain-marker 53");
    assert_eq!(message.part("text/html").trim(), "<p>html-marker 53</p>");
    assert!(data.contains("multipart/alternative"), "{data}");
    assert!(
        data.contains("text/plain") && data.contains("text/html"),
        "{data}"
    );
    assert!(
        data.contains("plain-marker 53") && data.contains("html-marker 53"),
        "{data}"
    );
    assert!(
        data.contains("List-Unsubscribe: <https://bi.example.com/alerts/7/leave>"),
        "{data}"
    );
    assert!(data.contains("Subject: =?utf-8?"), "{data}");
    // Everything on the wire is ASCII, so no server needs 8BITMIME.
    assert!(data.is_ascii());
    assert!(
        data.contains("Date: ") && data.contains("Message-ID: "),
        "{data}"
    );
}

#[tokio::test]
async fn a_refused_recipient_is_skipped_and_the_rest_still_go() {
    let smtp = FakeSmtp::start(refusing("b@x.com", u32::MAX))
        .await
        .unwrap();
    let targets = [
        target(1, "a@x.com"),
        target(2, "b@x.com"),
        target(3, "c@x.com"),
    ];
    let delivery = deliver(&smtp.config(), &targets, &content()).await.unwrap();
    assert_eq!(
        delivery,
        Delivery {
            sent: 2,
            rejected: vec![2]
        }
    );
    assert_eq!(smtp.connections(), 1);
    let sent: Vec<_> = smtp.messages().iter().map(|m| m.to[0].clone()).collect();
    assert_eq!(sent, ["a@x.com", "c@x.com"]);
}

#[tokio::test]
async fn a_recipient_refused_once_is_tried_again_and_goes() {
    let smtp = FakeSmtp::start(refusing("a@x.com", 1)).await.unwrap();
    let delivery = deliver(&smtp.config(), &[target(1, "a@x.com")], &content())
        .await
        .unwrap();
    assert_eq!(
        delivery,
        Delivery {
            sent: 1,
            rejected: vec![]
        }
    );
    let rcpts = smtp
        .lines()
        .iter()
        .filter(|l| l.starts_with("RCPT"))
        .count();
    assert_eq!(rcpts, 2);
}

#[tokio::test]
async fn an_address_that_is_not_one_is_counted_as_refused_without_asking_the_server() {
    let smtp = FakeSmtp::start(Behaviour::default()).await.unwrap();
    let targets = [target(1, "not an address"), target(2, "b@x.com")];
    let delivery = deliver(&smtp.config(), &targets, &content()).await.unwrap();
    assert_eq!(
        delivery,
        Delivery {
            sent: 1,
            rejected: vec![1]
        }
    );
}

#[tokio::test]
async fn a_name_with_a_line_break_cannot_add_a_header() {
    let smtp = FakeSmtp::start(Behaviour::default()).await.unwrap();
    let evil = Target {
        user_id: 1,
        name: "Eve\r\nBcc: victim@x.com".to_owned(),
        email: "a@x.com".to_owned(),
    };
    deliver(&smtp.config(), &[evil], &content()).await.unwrap();
    let data = &smtp.messages()[0].data;
    assert!(
        !data
            .lines()
            .any(|line| line.to_ascii_lowercase().starts_with("bcc:")),
        "{data}"
    );
}

#[tokio::test]
async fn nobody_to_send_to_opens_no_connection() {
    let smtp = FakeSmtp::start(Behaviour::default()).await.unwrap();
    let delivery = deliver(&smtp.config(), &[], &content()).await.unwrap();
    assert_eq!(delivery, Delivery::default());
    assert_eq!(smtp.connections(), 0);
}

#[tokio::test]
async fn the_login_is_sent_and_a_wrong_password_is_auth_failed() {
    let smtp = FakeSmtp::start(with_login("reports", "right-pass"))
        .await
        .unwrap();
    let delivery = deliver(&smtp.config(), &[target(1, "a@x.com")], &content())
        .await
        .unwrap();
    assert_eq!(delivery.sent, 1);

    let mut wrong = smtp.config();
    wrong.login = Some(Login {
        user: "reports".to_owned(),
        password: SmtpPassword::new("wrong-pass".to_owned()),
    });
    let err = deliver(&wrong, &[target(1, "a@x.com")], &content()).await;
    assert_eq!(err, Err(MailError::AuthFailed));
    assert!(!MailError::AuthFailed.is_retryable());
    assert_eq!(smtp.messages().len(), 1);
}

#[tokio::test]
async fn a_server_that_wants_a_login_and_gets_none_is_unavailable() {
    let smtp = FakeSmtp::start(with_login("reports", "p")).await.unwrap();
    let mut config = smtp.config();
    config.login = None;
    let err = deliver(&config, &[target(1, "a@x.com")], &content()).await;
    assert_eq!(err, Err(MailError::Unavailable));
    assert!(MailError::Unavailable.is_retryable());
}

#[tokio::test]
async fn a_required_starttls_that_the_server_lacks_sends_no_password() {
    let smtp = FakeSmtp::start(with_login("reports", "right-pass"))
        .await
        .unwrap();
    let mut config = smtp.config();
    config.security = Security::StartTls;
    let err = deliver(&config, &[target(1, "a@x.com")], &content()).await;
    assert_eq!(err, Err(MailError::Unavailable));
    assert!(
        smtp.lines().iter().all(|line| !line.starts_with("AUTH")),
        "{:?}",
        smtp.lines()
    );
    assert!(smtp.messages().is_empty());
}

#[tokio::test]
async fn an_unreachable_server_is_unavailable() {
    let smtp = FakeSmtp::start(Behaviour::default()).await.unwrap();
    let mut config = smtp.config();
    // A port nothing listens on: the listener's own, one below, is a guess;
    // binding and dropping a socket finds one that is free.
    let free = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    config.port = free.local_addr().unwrap().port();
    drop(free);
    let err = deliver(&config, &[target(1, "a@x.com")], &content()).await;
    assert_eq!(err, Err(MailError::Unavailable));
}

#[tokio::test]
async fn a_server_that_says_try_later_is_unavailable_and_keeps_nothing() {
    let smtp = FakeSmtp::start(Behaviour {
        busy: true,
        ..Behaviour::default()
    })
    .await
    .unwrap();
    let err = deliver(&smtp.config(), &[target(1, "a@x.com")], &content()).await;
    assert_eq!(err, Err(MailError::Unavailable));
    assert!(smtp.messages().is_empty());
}

#[tokio::test]
async fn the_mail_password_is_in_no_log_line_of_a_good_send_or_a_failed_one() {
    let (capture, _guard) = Capture::start();
    let marker = "hunter2-marker-pass";
    let smtp = FakeSmtp::start(with_login("reports", marker))
        .await
        .unwrap();
    deliver(&smtp.config(), &[target(1, "a@x.com")], &content())
        .await
        .unwrap();
    let mut wrong = smtp.config();
    wrong.login = Some(Login {
        user: "reports".to_owned(),
        password: SmtpPassword::new(format!("{marker}-wrong")),
    });
    assert_eq!(
        deliver(&wrong, &[target(1, "a@x.com")], &content()).await,
        Err(MailError::AuthFailed)
    );
    let mut plain_required = smtp.config();
    plain_required.security = Security::StartTls;
    assert!(
        deliver(&plain_required, &[target(1, "a@x.com")], &content())
            .await
            .is_err()
    );

    let log = capture.text();
    assert!(!log.is_empty(), "the capture saw nothing");
    assert!(!log.contains(marker), "{log}");
    assert!(!format!("{:?}", smtp.config()).contains(marker));
}

#[tokio::test]
async fn the_mail_turn_lets_one_job_in_and_a_request_gives_up_waiting() {
    let turn = Turn::new();
    let first = turn.take().await.unwrap();
    let waited = turn.take_within(std::time::Duration::from_millis(30)).await;
    assert!(matches!(waited, Err(AppError::ServerBusy)));
    drop(first);
    assert!(
        turn.take_within(std::time::Duration::from_millis(30))
            .await
            .is_ok()
    );
}

#[tokio::test]
async fn withdrawal_preserves_counts_and_channel_denial_stops_batch() {
    let targets = (1..=6).map(|id| target(id, "a@example.invalid")).collect();
    let mut audience = audience::Audience {
        members: 6,
        targets,
    };
    let mut batch = Delivery::default();
    let result = batch
        .send_to(&mut audience, |target| async move {
            match target.user_id {
                2 => Err(AppError::RecipientForbidden),
                3 => Ok(Delivery {
                    sent: 0,
                    rejected: vec![3],
                }),
                5 => Err(AppError::Forbidden),
                6 => panic!("continued after revocation"),
                _ => Ok(Delivery {
                    sent: 1,
                    rejected: vec![],
                }),
            }
        })
        .await;
    assert!(matches!(result, Err(AppError::Forbidden)));
    assert_eq!(
        (batch.sent, audience.members, batch.rejected),
        (2, 5, vec![3])
    );
}

#[tokio::test]
async fn draft_revocation_stops_before_connecting() {
    use crate::test_support::{fixtures, state};
    use bi_store::models::Role;

    let (_dir, state) = state().await.unwrap();
    let pool = &state.pool;
    let admin = fixtures::user(pool, "admin@example.invalid", "Admin", Role::Admin)
        .await
        .unwrap();
    let recipient = target(admin.id, &admin.email);
    let config = config::MailConfig {
        // An invalid host also prevents name resolution if the guard regresses.
        host: "\0".into(),
        port: 0,
        security: Security::Implicit,
        login: None,
        from: "sender@example.invalid".parse().unwrap(),
    };
    recipient.check_admin(pool).await.unwrap();
    sqlx::query("UPDATE users SET is_active = 0 WHERE id = ?")
        .bind(admin.id)
        .execute(pool)
        .await
        .unwrap();
    let checks = std::cell::Cell::new(0);
    let result = deliver_checked(&config, &recipient, &content(), || {
        checks.set(checks.get() + 1);
        recipient.check_admin(pool)
    })
    .await;
    assert!(matches!(result, Err(AppError::Forbidden)));
    assert_eq!(checks.get(), 1);
}

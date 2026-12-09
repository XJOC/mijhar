mod common;

use bi_store::StoreError;
use bi_store::models::SealedPassword;
use bi_store::repos::projects::ConnectionInput;
use bi_store::repos::{folders, projects};

#[tokio::test]
async fn project_create_update_list() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let created = common::project(&pool, "sales").await.unwrap();
    assert_eq!(created.slug, "sales");
    assert_eq!(created.kind, "mysql");

    let mut input = common::project_input("sales");
    input.name = "Sales DB".to_owned();
    input.max_rows = 100;
    input.is_active = false;
    let updated = projects::update(&pool, created.id, &input).await.unwrap();
    assert_eq!(updated.name, "Sales DB");
    assert_eq!(updated.max_rows, 100);
    assert!(!updated.is_active);

    assert_eq!(projects::list(&pool).await.unwrap(), vec![updated]);
    let missing = projects::update(&pool, 999, &input).await;
    assert!(matches!(missing, Err(StoreError::NotFound)));
}

#[tokio::test]
async fn duplicate_slug_or_env_key_is_conflict() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    common::project(&pool, "sales").await.unwrap();
    let other = common::project(&pool, "hr").await.unwrap();

    let mut same_slug = common::project_input("sales");
    same_slug.connection = ConnectionInput::EnvUrl("DB_URL_OTHER".to_owned());
    let err = projects::create(&pool, &same_slug).await.unwrap_err();
    assert!(matches!(err, StoreError::Conflict));
    assert_eq!(err.code(), "conflict");

    let mut same_key = common::project_input("finance");
    same_key.connection = ConnectionInput::EnvUrl("DB_URL_SALES".to_owned());
    let err = projects::create(&pool, &same_key).await.unwrap_err();
    assert!(matches!(err, StoreError::Conflict));

    // Renaming onto an existing slug is a conflict too.
    let err = projects::update(&pool, other.id, &common::project_input("sales"))
        .await
        .unwrap_err();
    assert!(matches!(err, StoreError::Conflict));
}

#[tokio::test]
async fn folder_create_update_list() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let project = common::project(&pool, "sales").await.unwrap();
    let b = folders::create(&pool, project.id, "B", 2).await.unwrap();
    let a = folders::create(&pool, project.id, "A", 1).await.unwrap();

    let names: Vec<String> = folders::list(&pool, project.id)
        .await
        .unwrap()
        .into_iter()
        .map(|f| f.name)
        .collect();
    assert_eq!(names, ["A", "B"]);

    let renamed = folders::update(&pool, b.id, "B2", 0).await.unwrap();
    assert_eq!(renamed.name, "B2");
    assert_eq!(folders::list(&pool, project.id).await.unwrap()[0].id, b.id);
    assert_ne!(a.id, b.id);

    let orphan = folders::create(&pool, 999, "X", 0).await;
    assert!(matches!(orphan, Err(StoreError::NotFound)));
    let missing = folders::update(&pool, 999, "X", 0).await;
    assert!(matches!(missing, Err(StoreError::NotFound)));
}

#[tokio::test]
async fn folder_with_dashboard_is_not_empty() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let project = common::project(&pool, "sales").await.unwrap();
    let folder = common::folder(&pool, project.id, "F").await.unwrap();
    let dashboard = common::dashboard(&pool, folder.id).await.unwrap();

    let err = folders::delete(&pool, folder.id).await.unwrap_err();
    assert!(matches!(err, StoreError::NotEmpty));
    assert_eq!(err.code(), "not_empty");

    sqlx::query("DELETE FROM dashboards WHERE id = ?")
        .bind(dashboard)
        .execute(&pool)
        .await
        .unwrap();
    folders::delete(&pool, folder.id).await.unwrap();
    let again = folders::delete(&pool, folder.id).await;
    assert!(matches!(again, Err(StoreError::NotFound)));
}

#[tokio::test]
async fn project_with_folder_is_not_empty() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let project = common::project(&pool, "sales").await.unwrap();
    let folder = common::folder(&pool, project.id, "F").await.unwrap();

    let err = projects::delete(&pool, project.id).await.unwrap_err();
    assert!(matches!(err, StoreError::NotEmpty));

    folders::delete(&pool, folder.id).await.unwrap();
    projects::delete(&pool, project.id).await.unwrap();
    assert!(projects::list(&pool).await.unwrap().is_empty());
    let again = projects::delete(&pool, project.id).await;
    assert!(matches!(again, Err(StoreError::NotFound)));
}

#[tokio::test]
async fn project_and_folder_get_by_id() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let project = common::project(&pool, "sales").await.unwrap();
    let folder = common::folder(&pool, project.id, "Main").await.unwrap();

    assert_eq!(projects::get(&pool, project.id).await.unwrap(), project);
    assert_eq!(folders::get(&pool, folder.id).await.unwrap(), folder);
    assert!(matches!(
        projects::get(&pool, 999).await,
        Err(StoreError::NotFound)
    ));
    assert!(matches!(
        folders::get(&pool, 999).await,
        Err(StoreError::NotFound)
    ));
}

#[tokio::test]
async fn project_get_by_slug() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let sales = common::project(&pool, "sales").await.unwrap();
    common::project(&pool, "crm").await.unwrap();

    assert_eq!(projects::get_by_slug(&pool, "sales").await.unwrap(), sales);
    assert!(matches!(
        projects::get_by_slug(&pool, "nope").await,
        Err(StoreError::NotFound)
    ));
}

fn fields(password: Option<&[u8]>) -> ConnectionInput {
    ConnectionInput::Fields {
        host: "db.example.com".to_owned(),
        port: 3306,
        user: "reader".to_owned(),
        password: password.map(|bytes| SealedPassword::new(bytes.to_vec())),
    }
}

#[tokio::test]
async fn a_connection_from_fields_keeps_its_password_until_replaced_or_dropped() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let mut input = common::project_input("sales");
    input.connection = fields(Some(b"sealed-1"));
    let created = projects::create(&pool, &input).await.unwrap();
    assert_eq!(created.env_url_key, None);
    assert_eq!(created.db_host.as_deref(), Some("db.example.com"));
    assert_eq!(
        (created.db_port, created.db_user.as_deref()),
        (Some(3306), Some("reader"))
    );
    let stored = |project: &bi_store::models::Project| {
        project
            .db_password_enc
            .as_ref()
            .map(|p| p.as_bytes().to_vec())
    };
    assert_eq!(stored(&created), Some(b"sealed-1".to_vec()));

    // No new password: the stored one stays.
    input.connection = fields(None);
    input.max_rows = 10;
    let kept = projects::update(&pool, created.id, &input).await.unwrap();
    assert_eq!(stored(&kept), Some(b"sealed-1".to_vec()));
    assert_eq!(kept.max_rows, 10);

    input.connection = fields(Some(b"sealed-2"));
    let replaced = projects::update(&pool, created.id, &input).await.unwrap();
    assert_eq!(stored(&replaced), Some(b"sealed-2".to_vec()));

    // The other method drops the fields and the password with them.
    input.connection = ConnectionInput::EnvUrl("SALES_URL".to_owned());
    let env = projects::update(&pool, created.id, &input).await.unwrap();
    assert_eq!(env.env_url_key.as_deref(), Some("SALES_URL"));
    assert_eq!(
        (env.db_host, env.db_port, env.db_user, env.db_password_enc),
        (None, None, None, None)
    );

    // Back to fields without a password: none until one is entered.
    input.connection = fields(None);
    let back = projects::update(&pool, created.id, &input).await.unwrap();
    assert_eq!((back.env_url_key, back.db_password_enc), (None, None));
}

#[tokio::test]
async fn the_sealed_bytes_do_not_reach_debug_output() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let mut input = common::project_input("sales");
    input.connection = fields(Some(b"marker-bytes"));
    let project = projects::create(&pool, &input).await.unwrap();
    let shown = format!("{project:?} {input:?}");
    assert!(!shown.contains("marker-bytes"));
    assert!(!shown.contains("109, 97"), "{shown}");
    assert!(shown.contains("SealedPassword(..)"));
}

#[tokio::test]
async fn the_schema_refuses_a_half_written_connection() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let both = sqlx::query(
        "INSERT INTO projects (name, slug, env_url_key, db_host, db_port, db_user, db_name) \
         VALUES ('a', 'a', 'A', 'h', 1, 'u', 'a')",
    )
    .execute(&pool)
    .await;
    let neither = sqlx::query("INSERT INTO projects (name, slug, db_name) VALUES ('b', 'b', 'b')")
        .execute(&pool)
        .await;
    let no_port = sqlx::query(
        "INSERT INTO projects (name, slug, db_host, db_user, db_name) VALUES ('c', 'c', 'h', 'u', 'c')",
    )
    .execute(&pool)
    .await;
    let bad_port = sqlx::query(
        "INSERT INTO projects (name, slug, db_host, db_port, db_user, db_name) \
         VALUES ('d', 'd', 'h', 70000, 'u', 'd')",
    )
    .execute(&pool)
    .await;
    let orphan_password = sqlx::query(
        "INSERT INTO projects (name, slug, env_url_key, db_password_enc, db_name) \
         VALUES ('e', 'e', 'E', x'00', 'e')",
    )
    .execute(&pool)
    .await;
    for (label, result) in [
        ("both", both),
        ("neither", neither),
        ("no port", no_port),
        ("bad port", bad_port),
        ("orphan password", orphan_password),
    ] {
        assert!(result.is_err(), "{label}");
    }
}

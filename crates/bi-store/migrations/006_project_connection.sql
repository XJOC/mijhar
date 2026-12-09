-- no-transaction
-- env_url_key صار اختيارياً، وتغيير NOT NULL في SQLite يتطلب إعادة بناء الجدول.
-- projects جدول أب: حذفه والمفاتيح الأجنبية مفعّلة يحذف صلاحياته وسجلاته (CASCADE) أو يفشل (RESTRICT).
-- لذلك يعمل الترحيل خارج معاملة sqlx، ويطفئ المفاتيح، ويبني الجدول في معاملته هو، ثم يعيدها.
PRAGMA foreign_keys = OFF;
BEGIN IMMEDIATE;
CREATE TABLE projects_new (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL DEFAULT 'mysql' CHECK (kind IN ('mysql', 'postgres', 'sqlite')),
    -- الطريقة الثانية: اسم متغير البيئة الذي يحوي الرابط. NULL = الاتصال من الشاشة
    env_url_key TEXT UNIQUE,
    -- الاتصال من الشاشة: الثلاثة معاً أو لا شيء
    db_host TEXT,
    db_port INTEGER CHECK (db_port BETWEEN 1 AND 65535),
    db_user TEXT,
    -- nonce من 12 بايت ثم النص المشفّر ووسمه (ChaCha20-Poly1305، مفتاح SECRET_KEY).
    -- NULL = لم تُدخل بعد (مشروع أنشأته أداة النقل مثلاً)، والتشغيل يرد source_not_configured
    db_password_enc BLOB,
    db_name TEXT NOT NULL,
    max_connections INTEGER NOT NULL DEFAULT 3,
    max_rows INTEGER NOT NULL DEFAULT 5000,
    max_bytes INTEGER NOT NULL DEFAULT 8388608,
    query_timeout_ms INTEGER NOT NULL DEFAULT 10000,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    CHECK ((env_url_key IS NULL) <> (db_host IS NULL)),
    CHECK ((db_host IS NULL) = (db_port IS NULL) AND (db_host IS NULL) = (db_user IS NULL)),
    CHECK (db_host IS NOT NULL OR db_password_enc IS NULL)
);
INSERT INTO projects_new (id, name, slug, kind, env_url_key, db_name, max_connections,
                          max_rows, max_bytes, query_timeout_ms, is_active, created_at)
    SELECT id, name, slug, kind, env_url_key, db_name, max_connections,
           max_rows, max_bytes, query_timeout_ms, is_active, created_at FROM projects;
-- آخر معرّف مُنح يُنقل قبل حذف الجدول القديم، فلا يعود معرّف مشروع محذوف.
DELETE FROM sqlite_sequence WHERE name = 'projects_new';
INSERT INTO sqlite_sequence (name, seq)
    SELECT 'projects_new', seq FROM sqlite_sequence WHERE name = 'projects';
DROP TABLE projects;
ALTER TABLE projects_new RENAME TO projects;
COMMIT;
PRAGMA foreign_keys = ON;

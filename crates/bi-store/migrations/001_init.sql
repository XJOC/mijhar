CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    -- يُحفظ بأحرف صغيرة، ويُقارَن بلا حساسية لحالة الأحرف
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL DEFAULT '',
    -- يُملآن عند أول دخول ناجح؛ sub فريد داخل مزود واحد فقط
    oidc_issuer TEXT,
    oidc_sub TEXT,
    role TEXT NOT NULL CHECK (role IN ('admin', 'viewer')),
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (oidc_issuer, oidc_sub)
);

CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);

CREATE TABLE projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    -- المحركات الثلاثة المعتمدة؛ تغيير CHECK في SQLite يتطلب إعادة بناء الجدول، فتُكتب كلها الآن.
    -- التطبيق يرفض نوعاً لم يُبنَ محركه بعد (رمز source_kind_unsupported).
    kind TEXT NOT NULL DEFAULT 'mysql' CHECK (kind IN ('mysql', 'postgres', 'sqlite')),
    -- اسم متغير البيئة الذي يحوي رابط مستخدم القراءة الخاص بهذا المشروع؛ لا كلمات مرور هنا
    env_url_key TEXT NOT NULL UNIQUE,
    -- اسم القاعدة في MySQL وPostgreSQL؛ 'main' في SQLite
    db_name TEXT NOT NULL,
    max_connections INTEGER NOT NULL DEFAULT 3,
    max_rows INTEGER NOT NULL DEFAULT 5000,
    max_bytes INTEGER NOT NULL DEFAULT 8388608,
    query_timeout_ms INTEGER NOT NULL DEFAULT 10000,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE folders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_folders_project ON folders(project_id);

CREATE TABLE dashboards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    folder_id INTEGER NOT NULL REFERENCES folders(id) ON DELETE RESTRICT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    -- JSON يطابق struct DashboardFilters: الاسم، النوع text|number|date، القيم المسموحة، متعدد أم لا
    filters_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_dashboards_folder ON dashboards(folder_id);

CREATE TABLE widgets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    -- حذف لوحة بعد تأكيد المدير يحذف بطاقاتها
    dashboard_id INTEGER NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    chart_type TEXT NOT NULL CHECK (chart_type IN ('kpi', 'line', 'bar', 'area', 'pie', 'table')),
    sql_query TEXT NOT NULL,
    -- JSON يطابق struct VisualConfig: المحاور والألوان والتنسيق
    visual_config_json TEXT NOT NULL DEFAULT '{}',
    -- الشبكة ثابتة من 4 أعمدة في v1
    position INTEGER NOT NULL DEFAULT 0,
    width INTEGER NOT NULL DEFAULT 2 CHECK (width BETWEEN 1 AND 4),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_widgets_dashboard ON widgets(dashboard_id);

CREATE TABLE project_permissions (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    -- 1 = كل مجلدات المشروع؛ 0 = المجلدات في folder_permissions فقط
    all_folders INTEGER NOT NULL DEFAULT 0,
    can_browse_tables INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, project_id)
);

CREATE TABLE folder_permissions (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    folder_id INTEGER NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, folder_id)
);

CREATE TABLE query_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    widget_id INTEGER REFERENCES widgets(id) ON DELETE SET NULL,
    source TEXT NOT NULL CHECK (source IN ('dashboard', 'explorer', 'editor', 'export')),
    duration_ms INTEGER NOT NULL,
    row_count INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL CHECK (status IN ('ok', 'error', 'timeout', 'blocked', 'truncated')),
    error_code TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_query_logs_created ON query_logs(created_at DESC);

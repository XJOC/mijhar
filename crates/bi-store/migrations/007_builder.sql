-- تعريف منشئ الأسئلة بجانب SQL الذي ولّده. NULL = بطاقة SQL.
-- JSON يطابق struct BuilderDef (القسم 8). اللوحة تشغّل sql_query دائماً، ولا تقرأ هذا العمود.
ALTER TABLE widgets ADD COLUMN builder_json TEXT;

-- أسماء يكتبها المدير لجداول المشروع وأعمدته. لا تُفحص على القاعدة: اسم لعمود حُذف يبقى ولا يظهر.
CREATE TABLE schema_labels (
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    table_name TEXT NOT NULL CHECK (length(table_name) BETWEEN 1 AND 64),
    -- '' = اسم الجدول نفسه
    column_name TEXT NOT NULL DEFAULT '' CHECK (length(column_name) <= 64),
    label TEXT NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 60),
    PRIMARY KEY (project_id, table_name, column_name)
) WITHOUT ROWID;

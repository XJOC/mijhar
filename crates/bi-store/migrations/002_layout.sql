-- شكل اللوحة: seamed = البطاقات يفصلها خط رفيع، spaced = مسافة وإطار لكل بطاقة
ALTER TABLE dashboards ADD COLUMN layout TEXT NOT NULL DEFAULT 'seamed'
    CHECK (layout IN ('seamed', 'spaced'));
-- ارتفاع البطاقة بعدد صفوف الشبكة
ALTER TABLE widgets ADD COLUMN height INTEGER NOT NULL DEFAULT 2
    CHECK (height BETWEEN 1 AND 3);
-- بطاقة المؤشر يكفيها صف واحد
UPDATE widgets SET height = 1 WHERE chart_type = 'kpi';

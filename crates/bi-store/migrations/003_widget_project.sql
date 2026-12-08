-- مشروع البطاقة حين يختلف عن مشروع لوحتها. NULL = مشروع اللوحة.
-- RESTRICT: المشروع لا يُحذف وبطاقة في لوحة مشروع آخر تقرأ منه.
ALTER TABLE widgets ADD COLUMN project_id INTEGER REFERENCES projects(id) ON DELETE RESTRICT;

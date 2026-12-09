# المسار: import-mbql-last

| | |
| --- | --- |
| المرحلة | الإصدار الثاني، نقل Metabase: آخر سؤالين مبنيين بالواجهة (الخطة 2.21) |
| الفرع | `track/import-mbql-last` |
| الـworktree | `../mijhar-wt/import-mbql-last` |
| يعتمد على | `main` بعد دمج `import-mbql-tail` |
| يعمل بالتوازي مع | ما لا يمس `tools/metabase-import/` |

## الهدف
على التصدير الثالث (أعمدة كل جدول صارت فيه) تُرجم 78 سؤالاً من 81. سؤالان يرفضهما المترجم بسبب `a join that adds columns to a stage with fields or expressions`. الثالث جدول مؤرشف ويبقى مرفوضاً.

**العقد:** `PROJECT_PLAN.md` القسم 10، المرحلة 7، "إضافات الخطة 2.21"، السطر عن مرحلة لها `fields` أو تعابير مع ربط يضيف أعمدة. لا تغيّر العقد.

## الشرائح
1. اقرأ في كود Metabase المفتوح (MBQL lib، `returned-columns` وما يستدعيه) ترتيب الأعمدة حين تجتمع `fields` المرحلة والتعابير وأعمدة ربط `fields = all` أو قائمة، واذكر الملف والسطر في التقرير.
2. اختبار فاشل أولاً، ثم الترجمة بالترتيب نفسه وبأسماء Metabase (`<alias>__<column>` لأعمدة الربط). اختبار حي على MySQL وMariaDB.
3. احذف سبب الرفض القديم واختباره، وأبقِ رفض ما لا يغطيه الترتيب المقروء.

## الملفات المسموح تعديلها
* `tools/metabase-import/src/mbql/**` و`tools/metabase-import/tests/**`.
* `docs/reports/import-mbql-last.md`.

**الممنوع:** لا تفتح `target/metabase-export` في مجلد `main` ولا تنسخه. لا `crates/` ولا `scripts/`.

## الفحوص
* `just check` كاملاً (`export CARGO_TARGET_DIR="$PWD/target"`).
* `MYSQL_PORT=33481 MARIADB_PORT=33482 POSTGRES_PORT=33483 scripts/test-db.sh -p metabase-import --features metabase-import/live-db -- generated_sql`.

## الإغلاق
كما في `AGENTS.md` البند و: دمج `main`، ثم `just check`، ثم `--ff-only`، ثم حذف `target/` وحاوياتك، والتقرير بالعربية في `docs/reports/import-mbql-last.md` قبل الدمج.

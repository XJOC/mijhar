# المسار: import-mbql-tail

| | |
| --- | --- |
| المرحلة | الإصدار الثاني، نقل Metabase: آخر الأسئلة المبنية بالواجهة (الخطة 2.21) |
| الفرع | `track/import-mbql-tail` |
| الـworktree | `../mijhar-wt/import-mbql-tail` |
| يعتمد على | `main` بعد دمج `builder-import` و`db-import` (يعدّلان الملفات نفسها) |
| يعمل بالتوازي مع | ما لا يمس `tools/metabase-import/` ولا `scripts/metabase-export.*` |

## الهدف
على التصدير الحقيقي تُرجم 70 سؤالاً ورُفض 11. هذا المسار يترجم عشرة منها، ويبقى المؤرشف مرفوضاً.

**العقد:** `PROJECT_PLAN.md` القسم 10، المرحلة 7، بند "مترجم الأسئلة المبنية بالواجهة" وفرعه "إضافات الخطة 2.21". لا تغيّر العقد.

## الشرائح (اختبار فاشل أولاً في كل واحدة، واختبار حي حين يتغير SQL)
1. **`%` و`_` و`\` في نص البحث (4 أسئلة):** التهريب بـ`!` و`ESCAPE '!'` في `contains` و`does-not-contain` و`starts-with` و`ends-with`، مع `case-sensitive` كما هو. اختبار حي بنص فيه `%` و`_` على MySQL وMariaDB.
2. **`relative-time-interval` (سؤالان):** اقرأ معناه في كود Metabase المفتوح (MBQL lib، الإصدار الحالي) واذكر الملف والسطر في التقرير. الإزاحة سالبة وموجبة، و`current`. اختبار حي بتواريخ محسوبة باليد.
3. **`the column Donors__id is not in the source` (سؤالان):** شخّص أولاً: اسم عمود ربط في سؤال مصدر (`<alias>__<column>`) لا يجده المترجم. أصلح الخلل حيث يقرأ المترجم أعمدة السؤال المصدر، واكتب السبب في التقرير.
4. **ربط يضيف أعمدة لصفوف خام (سؤالان):**
   * التصدير: `scripts/metabase-export.sh` و`.jq` يجلبان أعمدة كل جدول يستعمله سؤال مصدراً أو ربطاً (`id` و`name` و`base_type` و`table_id`، بلا `visibility_type` = `sensitive` أو `retired`)، في `fields.json` نفسه. اختبار في `tests/export_script.rs` أن لا حقل غير هذه يُكتب.
   * المترجم: `fields` = `all` أو غائب في الربط يكتب أعمدة الجدول المربوط الظاهرة بأسماء Metabase.
5. **عدّاد الرفض في التقرير:** بلا تغيير في شكله.

## الملفات المسموح تعديلها
* `tools/metabase-import/src/mbql/**` و`tools/metabase-import/tests/**` (ومنها fixtures).
* `scripts/metabase-export.sh` و`scripts/metabase-export.jq`.
* `docs/reports/import-mbql-tail.md`.

**الممنوع:** لا تفتح `target/metabase-export` في مجلد `main` ولا تنسخه، ولا تشغّل سكربت التصدير على Metabase حقيقي. المحادثة التي أطلقتك تشغّل الأداة على التصدير الحقيقي بعد دمجك. لا `crates/`.

## الفحوص
* `just check` كاملاً (`export CARGO_TARGET_DIR="$PWD/target"`).
* الاختبار الحي: `MYSQL_PORT=33481 MARIADB_PORT=33482 POSTGRES_PORT=33483 scripts/test-db.sh -p metabase-import --features metabase-import/live-db -- generated_sql`.

## الإغلاق
كما في `AGENTS.md` البند و: دمج `main` (احفظ سطور الطرفين في `tools/metabase-import/`، وشغّل اختبارات الأداة كلها بعده)، ثم `just check`، ثم `--ff-only`، ثم حذف `target/` وحاوياتك، والتقرير بالعربية في `docs/reports/import-mbql-tail.md` قبل الدمج.

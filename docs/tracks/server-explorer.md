# المسار: server-explorer

| | |
| --- | --- |
| المرحلة | 4 (مسارات المستعرض) |
| الفرع | `track/server-explorer` |
| الـworktree | `../mijhar-wt/server-explorer` |
| يعتمد على | `engine-explorer` و`server-query` (مدموجان) |
| يعمل بالتوازي مع | `mem-linux` (في `scripts/` و`Dockerfile`) ومسارات الواجهة |
| يفتح الطريق لـ | `web-explorer`، والإكمال التلقائي في المحرر |

## الهدف
ثلاثة مسارات فوق `bi_engine::explorer`: `GET /projects/:id/schema`، و`GET /projects/:id/tables/:table/rows`، و`GET /projects/:id/tables/:table/export.csv`. المرجع: القسم 7 والقسم 8 في `PROJECT_PLAN.md`، وفقرة "ما يستدعيه `server-explorer`" في `docs/reports/engine-explorer.md`، و`docs/reports/server-query.md`.

## الملفات المسموح تعديلها
* `crates/bi-server/**`
* `PROJECT_PLAN.md`: فقرة "أشكال مشتركة" في القسم 8 فقط
* `frontend/src/i18n/ar.json`: سطور `errors.<code>` لرموز جديدة فقط
* `scripts/test-db.sh`: فقط إن لزم لتشغيل اختباراتك الحية

لا تلمس `bi-engine` ولا `bi-store` ولا باقي `frontend`. إن نقص شيء فيهما، توقف واكتبه في التقرير.

## قرارات محسومة (من المدير)
* **`has_next`** يُرسل في ترويسة `X-Has-Next: true|false`. جسم الصفحة هو ناتج المحرك كما هو (`{"columns", "rows", "truncated"}`)، قطعاً بلا غلاف ولا إعادة تجميع.
* **رموز الحالة:** `explorer_unknown_table` يصير `404`. `explorer_unknown_column` و`explorer_invalid_page` و`catalog_too_large` تبقى `422`.
* **شكل `/schema`:** الجداول، ولكل جدول أعمدته (الاسم والنوع وهل هو مفتاح أساسي) وعلاقاته (العمود، والجدول والعمود المقصودان). يُبنى بـ`struct` بـ`serde` في الخادم، لأن المحرك بلا `serde`.

## قواعد خاصة بالمسار
* **الأشكال أولاً:** الطلب والرد والترويسات في القسم 8 قبل الكود، في commit وحده.
* **الصلاحية:** `can_browse_tables` وحده عبر دالة جديدة في `rbac.rs` (المدير دائماً). مستخدم يرى لوحات المشروع بلا `can_browse_tables` يأخذ `403`. مشروع غير ظاهر له يأخذ `403` أيضاً، لا `404`.
* **الترتيب في كل طلب:** الجلسة، ثم الصلاحية، ثم المشروع نشط، ثم المحرك. يُعاد استعمال `runnable_source` و`run_logged` من `query/mod.rs`؛ لا مسار تنفيذ ثانٍ.
* **`query_logs`:** صف بالمصدر `explorer` لكل صفحة، و`export` للتصدير. طلب `/schema` لا يُسجَّل.
* **لا كاش نتائج** للمستعرض. فهرس الجداول يحفظه المحرك نفسه.
* **إبطال الفهرس:** تعديل المشروع أو تعطيله أو حذفه يزيل فهرسه مع الـpool (`forget_project`).
* **التصدير:** الترويسات نفسها كتصدير البطاقة (`X-Row-Count` دائماً، و`X-Truncated: true` عند القطع)، واسم الملف `<table>.csv` بعد التحقق أن الجدول من الفهرس.
* لا اسم جدول ولا قيمة بحث أو فلتر في `tracing`.
* `routes/widgets.rs` بلغ 534 سطراً مع اختباراته: لا تضف إليه. ملفاتك جديدة.

## الشرائح (commit لكل شريحة على الأقل)

### 1. الأشكال في القسم 8
### 2. الصلاحية و`/schema`
**اختبارات:** `viewer` بلا `can_browse_tables` يأخذ `403`، ومشروع معطّل، ومدير بلا صف صلاحية يدخل.
### 3. `/rows`
**اختبارات:** معاملات الاستعلام كلها تصل المحرك، وصفحة 0 وحجم 201 يُرفضان بالرمز الصحيح، وجدول خارج الفهرس `404`، و`X-Has-Next` في الحالتين، وصف `query_logs` بالمصدر `explorer`.
### 4. `/export.csv`
**اختبارات:** ترويستا القطع، وBOM، والفرز والبحث نفسهما يطبَّقان على التصدير.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* الاختبارات الحية خلف ميزة `live-db` وتُشغَّل بـ`just test-db`. مسار آخر قد يشغّلها معك: استعمل `COMPOSE_PROJECT_NAME=mijhar-test-explorer MYSQL_PORT=33081 MARIADB_PORT=33082`.
* **البناء في مجلد خاص:** `export CARGO_TARGET_DIR="$PWD/target"` قبل أي أمر cargo، لأن المجلد المشترك يخلط ملفات مسارين في الـcrate نفسه.
* `just mem 5` يمر، واذكر RSS قبل المسار وبعده.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/server-explorer.md`، وفيه ما تحتاجه الواجهة (المسارات والترويسات وأشكال الخطأ).

# المسار: share-links

| | |
| --- | --- |
| المرحلة | الإصدار الثاني، مطابقة Metabase البند 7: الرابط العام، الخادم وأداة النقل (الخطة 2.24) |
| الفرع | `track/share-links` |
| الـworktree | `../mijhar-wt/share-links` |
| يعتمد على | `main` بعد دمج `share-xlsx` (جدول `public_links` من `008_drill_share.sql` موجود منذ `drill-server`) |
| يعمل بالتوازي مع | `drill-web` إن لم ينتهِ |

## الهدف
بعد هذا المسار ينشئ المدير رابطاً عاماً للوحة بفلاتر ثابتة ويلغيه، ويفتح الزائر بلا حساب الصفحة وبطاقاتها. **هذا أخطر سطح في المنتج:** لوحة مفتوحة لمن لا حساب له. لا يُدمج المسار إلا والاختبارات الأحد عشر في العقد تمر كلها.

**العقد:** `PROJECT_PLAN.md` القسم 7 البند 13 (كل بنوده)، والقسم 6 (`public_links`)، والقسم 8 فقرة "الروابط العامة (الخطة 2.24)" ورموز أخطائها، وبند أداة النقل تحت البند 7 في القسم 10. لا تغيّر العقد. إن وجدت فيه ما لا يعمل أو ثغرة، توقف واكتب السبب في التقرير.

## الشرائح (اختبار فاشل أولاً في كل واحدة)
1. **المستودع:** إنشاء الرابط (الحدّان 20 و200 في المعاملة نفسها، فطلبان متزامنان لا يتجاوزانهما)، والقائمة بأسماء اللوحة والمجلد والمشروع والمنشئ، والحذف، والبحث بالـhash، وكتابة `last_opened_at` مرة كل 10 دقائق بشرط في جملة `UPDATE` نفسها. نوع `filters_json` واحد بـ`serde`.
2. **الرمز:** توليده بدالة معرّف الجلسة الموجودة (`auth/session.rs`) وhash بـ`stored_id` نفسها، لا دالة ثانية. فحص الشكل (64 حرفاً من `[0-9a-f]`) قبل أي قراءة. `Debug` لنوع الرابط لا يطبع الـhash.
3. **مسارات الإدارة:** `GET /admin/public-links` و`POST /admin/dashboards/:id/public-links` و`DELETE /admin/public-links/:id` بقواعد العقد. الرمز في رد الإنشاء وحده.
4. **المسارات العامة:** موجّه (router) خاص لا يمر بمستخرج الجلسة ولا بفحص الصلاحيات. `GET /public/:token` من نوع `PublicDashboard` الخاص (لا من نوع اللوحة). `POST /public/:token/widgets/:id/run` بلا جسم، بفلاتر الرابط، عبر دالة التشغيل الموجودة (القالب والحارس والمنفّذ والكاش والسجل) لا نسخة منها. سجل `public` بلا مستخدم.
5. **الحدود والترويسات والسجل:** العدّاد 120 في الدقيقة لكل رابط (`429 rate_limited` مع `Retry-After`)، و`Semaphore` عام بخانة قبل خانة التزامن، بانتظار 10 ثوانٍ ثم `503 server_busy`. الترويسات الثلاث على كل رد عام وعلى `/p/*` في `assets.rs`. `origin.rs` لا يكتب مسار `/p/` أو `/api/v1/public/` في السجل.
6. **الرموز:** `public_link_not_found` و`public_link_limit` و`rate_limited` في مكان بناء الأخطاء الوحيد، وسطور `errors.<code>` في `ar.json` و`en.json`.
7. **اختبارات الأمان الأحد عشر** في القسم 7 البند 13، كل واحد باسم يدل عليه، في `crates/bi-server/tests/public_links.rs`. بالإضافة إليها: مشترك `tracing-subscriber` بمستوى `trace` يلتقط السجل أثناء الإنشاء والفتح والتشغيل وطلب مرفوض بـOrigin، ثم يُبحث فيه عن الرمز: لا يظهر.
8. **أداة النقل:**
   * **سكربت التصدير** (`scripts/metabase-export.jq`) لا يحفظ `public_uuid` اليوم. أضف إلى اللوحة حقلاً منطقياً `has_public_link` (هل `public_uuid` غير فارغ) و`enable_embedding`. **الـUUID نفسه لا يُكتب في ملف التصدير أبداً:** هو رابط يفتح بيانات Metabase. اختبار في `tests/export_script.rs` يثبت ذلك.
   * **التقرير:** يعدّ اللوحات التي لها `has_public_link` بأسمائها، ويذكر مرة أن التضمين وصلاحيات التنزيل لا تُنقل، ويسمّي بطاقات `click_behavior` من نوع "الذهاب إلى لوحة أو سؤال أو رابط"، ويعدّ أسئلة SQL بلا مصدر صفوف. تصدير قديم بلا الحقل الجديد يُقرأ بلا خطأ ويُعدّ صفراً.
   * لا تنشئ أداة النقل رابطاً. الاختبارات على عينات `tools/metabase-import/tests/fixtures/` (لا على `target/metabase-export`).

## الأداء
* طلب عام = قراءة SQLite واحدة بالفهرس الفريد، ثم التشغيل كأي بطاقة. `last_opened_at` كتابة واحدة كل 10 دقائق على الأكثر.
* زوار الروابط يأخذون خانة تزامن واحدة على الأكثر، والكاش يخدم الفلاتر الثابتة.
* العدّاد محدود بعدد الروابط (200).
* `just mem` قبل الإغلاق، ومعه طلبات عامة متزامنة على رابط واحد (AGENTS.md هـ-4). سجّل RSS قبل وبعد.

## الملفات المسموح تعديلها
* `crates/bi-store/src/**`.
* `crates/bi-server/src/**` (`routes/public*` و`routes/admin/public_links*` الجديدة، و`routes/mod.rs`، و`assets.rs` للترويسات، و`auth/origin.rs` لسطر السجل، و`error.rs`، و`state.rs` للعدّاد والـ`Semaphore`) و`crates/bi-server/tests/**`.
* `tools/metabase-import/**`: سطور التقرير واختباراتها وعيناتها وحدها.
* `scripts/metabase-export.jq`: حقلا اللوحة وحدهما.
* `frontend/src/api/types.ts`: أنواع الرابط فقط، و`frontend/src/i18n/ar.json` و`en.json`: سطور الرموز.
* `scripts/mem-load.sh` إن لزم.
* `docs/reports/share-links.md`.

**الممنوع:** لا شاشات واجهة (مسار `share-links-web`). لا مكتبة جديدة. لا تقرأ `target/metabase-export` في مجلد `main`.

## الفحوص
* `export CARGO_TARGET_DIR="$PWD/target"`، و`just check` كاملاً.
* `just test-db` بـ`MYSQL_PORT=33521 MARIADB_PORT=33522 COMPOSE_PROJECT_NAME=mijhar-share-links`.
* `just mem` بـ`PORT=8181` وMySQL مؤقتة على 33523 (حاوية `mijhar-links-mem-mysql`). يُحذف `target/release` والحاويات بعده.
* لا تلمس الخادم على 8080.

## الإغلاق
كما في `AGENTS.md` البند و: التقرير بالعربية في `docs/reports/share-links.md`، وفيه جدول بالاختبارات الأحد عشر واسم كل واحد ونتيجته، ثم `git merge main`، ثم `just check`، ثم `--ff-only`، ثم حذف `target/` وحاوياتك.

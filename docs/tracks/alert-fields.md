# المسار: alert-fields

| | |
| --- | --- |
| المرحلة | الإصدار الثاني: اسم البطاقة ولوحتها في رد التنبيه (الخطة 2.29) |
| الفرع | `track/alert-fields` |
| الـworktree | `../mijhar-wt/alert-fields` |
| يعتمد على | `main` بعد الخطة 2.29 |
| يعمل بالتوازي مع | `alert-reports-web` (واجهة) |

## الهدف
قائمة التنبيهات تطلب اليوم كل لوحة وحدها لتعرف اسم البطاقة ولوحتها (`cardIndex.ts`). بعد هذا المسار يأتي ذلك في رد التنبيه، وتطلب القائمة التنبيهات وشجرة العمل فقط.

**العقد:** `PROJECT_PLAN.md` القسم 0 (الإصدار 2.29) والقسم 8 فقرة التنبيه: `card_title` و`dashboard_id` و`filter_labels` للقراءة في `GET` و`POST` و`PUT`، ولا تُقبل في جسم الطلب. لا تغيّر العقد.

## الشرائح (اختبار فاشل أولاً)
1. **المخزن:** القائمة والتنبيه الواحد يعيدان عنوان البطاقة ومعرّف لوحتها وفلاتر اللوحة بـjoin، بلا استعلام لكل تنبيه.
2. **المسارات:** الحقول الثلاثة في كل رد تنبيه. `filter_labels` أسماء الفلاتر المضبوطة في التنبيه وحدها. اختبار أن الجسم الذي يحملها يُرفض كما يُرفض أي حقل مجهول.
3. **الواجهة:** نوع `Alert` في `api/mailTypes.ts`، والقائمة تبني المشروع والمجلد واللوحة من شجرة العمل و`dashboard_id`، ولا تستعمل `useCardIndex(null)`. لوحة التفاصيل تطلب لوحتها وحدها إن احتاجت أكثر. الحالات الأربع كما هي.

## الأداء
* القائمة: استعلام SQLite واحد للتنبيهات وبطاقاتها. لا تزد عدد استعلامات المستلمين.
* المتصفح: صفر طلب `GET /dashboards/:id` عند فتح القائمة. أثبته باختبار.

## الملفات المسموح تعديلها
* `crates/bi-store/src/repos/alerts/**` و`crates/bi-store/tests/**`.
* `crates/bi-server/src/routes/admin/alerts/**`.
* `frontend/src/features/admin/alerts/**` و`frontend/src/api/mailTypes.ts`.
* `docs/reports/alert-fields.md`.

**الممنوع:** لا ترحيل. لا مكتبة جديدة. لا تلمس `features/mail/**` ولا `crates/bi-server/src/reports/**`.

## الفحوص
* `export CARGO_TARGET_DIR="$PWD/target"`، و`just check` كاملاً.
* الاختبارات الحية للتنبيهات: `MYSQL_PORT=33561 MARIADB_PORT=33562 POSTGRES_PORT=33563 COMPOSE_PROJECT_NAME=mijhar-alert-fields scripts/test-db.sh -- alerts`.
* لا `just mem`: لا يمس مسار الاستعلام.

## الإغلاق
كما في `AGENTS.md` البند و: التقرير بالعربية في `docs/reports/alert-fields.md`، ثم `git merge main`، ثم `just check`، ثم `--ff-only`، ثم حذف `target/` وحاوياتك.

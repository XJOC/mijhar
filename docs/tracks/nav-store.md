# المسار: nav-store

| | |
| --- | --- |
| المرحلة | الإصدار الثاني، التنقل: المخزن والخادم (الخطة 2.26) |
| الفرع | `track/nav-store` |
| الـworktree | `../mijhar-wt/nav-store` |
| يعتمد على | `main` بعد دمج `plan-nav`. الترحيل 010 يُكتب بعد 009: إن لم يُدمج `alert-server` بعد، اكتب 010 واختبره على 008، ثم أعد الاختبار بعد `git merge main` |
| يعمل بالتوازي مع | `nav-shell` (واجهة)، و`alert-server` (محادثة أخرى) |

## الهدف
بعد هذا المسار يحفظ الخادم المفضلة وآخر ما فُتح لكل مستخدم، ويعطي الشجرة ما تحتاجه صفحات التصفح، وينقل اللوحة بين المجلدات، ويحمل شكل البطاقات إعداداً واحداً للمؤسسة.

**العقد:** `PROJECT_PLAN.md` القسم 0 (الإصدار 2.26)، والقسم 6 (`010_navigation.sql`)، والقسم 8: سطرا Me وSettings، وشكل `GET /workspace/tree`، و`PUT /admin/dashboards/:id`، وفقرة "التنقل (الخطة 2.26)"، وخروج `layout` من اللوحة. لا تغيّر العقد.

## الشرائح (اختبار فاشل أولاً في كل واحدة)
1. **الترحيل:** `010_navigation.sql` كما في العقد، واختبار الترحيل المكتوب فيه.
2. **إعدادات المؤسسة:** مستودع `app_settings` بـenum للمفاتيح (`BoardLayout`)، و`GET /settings` و`PUT /admin/settings`. `layout` يخرج من قراءة اللوحة وكتابتها (الحقل المجهول يُرفض كما يُرفض اليوم)، و`GET /public/:token` يملأ `layout` من `board_layout`. أداة النقل تتوقف عن كتابة `layout`.
3. **نقل اللوحة:** `folder_id` في `PUT /admin/dashboards/:id`، ومجلد غير موجود `422 invalid_input`. الصلاحية بعد النقل تتبع المجلد الجديد (اختبار: مشاهد له المجلد القديم وحده يفقد اللوحة).
4. **الشجرة:** `card_count` و`updated_at` و`favorite` لكل لوحة، باستعلامين مجمّعين لكل الشجرة (العدد، والمفضلة)، لا استعلام لكل لوحة. اختبار يعدّ الاستعلامات أو يثبت أنها ثابتة مع 50 لوحة.
5. **المفضلة:** `PUT` و`DELETE /me/favorites/:dashboard_id` بقواعد العقد: مكرر بلا خطأ، ولوحة غير مسموحة `403`، والحادية والخمسون `422`.
6. **آخر ما فُتح:** الكتابة داخل `GET /dashboards/:id` وأول صفحة صفوف بلا بحث، في معاملة واحدة مع حذف ما بعد الثامن. فشل الكتابة يُسجَّل ولا يفشل الطلب. `GET /me/recent` يسقط ما لم يعد مسموحاً أو موجوداً.
7. **الأنواع:** `frontend/src/api/types.ts` بالأشكال الجديدة، وحذف `layout` من نوع اللوحة، بما يكفي ليبقى typecheck ناجحاً (صفحة المحرر التي تعرض `layout` تُحذف منها القائمة فقط، والواجهة الكاملة في `nav-browse`).

## الأداء
* لا يمس مسار الاستعلام على قواعد المشاريع، فلا `just mem`.
* فتح اللوحة يضيف كتابة SQLite واحدة صغيرة (إدراج وحذف في معاملة)، بلا طلب جديد من المتصفح.
* الشجرة: عدد الاستعلامات ثابت مهما زادت اللوحات.
* الحدود: 8 لآخر ما فُتح، و50 للمفضلة، لكل مستخدم.

## الملفات المسموح تعديلها
* `crates/bi-store/migrations/010_navigation.sql` (جديد)، و`crates/bi-store/src/**`.
* `crates/bi-server/src/**` و`crates/bi-server/tests/**`.
* `tools/metabase-import/src/**` و`tools/metabase-import/tests/**`: سطور `layout` وحدها.
* `frontend/src/api/types.ts`، و`frontend/src/features/editor/LayoutSection.tsx` وما يستورده إن لزم حذف قائمة الشكل، وسطور `ar.json` و`en.json` لما يُحذف.
* `docs/reports/nav-store.md`.

لا شاشات جديدة، ولا مكتبة.

## الفحوص
* `export CARGO_TARGET_DIR="$PWD/target"`، و`just check` كاملاً.
* `just test-db` بـ`MYSQL_PORT=33541 MARIADB_PORT=33542 COMPOSE_PROJECT_NAME=mijhar-nav-store`.
* خادم على 8211 للتجربة اليدوية: فتح لوحتين ثم `GET /me/recent`. لا تلمس الخادم على 8080.

## الإغلاق
كما في `AGENTS.md` البند و: التقرير بالعربية في `docs/reports/nav-store.md`، ثم `git merge main`، ثم `just check`، ثم `--ff-only`، ثم حذف `target/` وحاوياتك.

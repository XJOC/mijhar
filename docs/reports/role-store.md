# تقرير إغلاق: role-store

المسار: `track/role-store`. الهدف (الخطة 2.28 على أهداف 2.31): المخزن للأدوار التي يكتبها المدير، وصلاحياتها الفعلية، ومولّد SQL على الخادم. لا مسار API ولا شاشة بعد، فلا أحد يستطيع إنشاء دور من المنتج.

## ما ورثه المسار

على الفرع ثلاثة commits من قبل فصل المشاريع عن القواعد. قرأت فرقها كله، ولم أجد فيه شيئاً خارج المسار.
* مولّد SQL: بقي كما هو.
* الترحيل والمستودع والصلاحيات الفعلية: كانت على الشكل القديم (منح على المشروع بـ`all_folders` و`can_build`)، فأعدت كتابتها. وعند التعارض أخذت كود الصلاحيات من `main`.

## ما صار يعمل

1. **الترحيل `011_roles.sql`:** نص القسم 6 حرفياً.
2. **المستودع:** قائمة وقراءة وإنشاء وتعديل (يستبدل المنح في معاملة واحدة) وحذف. دور له أصحاب خطأ `role_in_use`. الاسم المكرر، و"مدير" و"مشاهد" و"admin" و"viewer"، `Conflict`. الحدود: 100 دور، و2000 مجلد و200 قاعدة في الدور.
3. **الإسناد:** `users::update` تكتب الدور مع بقية التعديل في جملة واحدة.
4. **الصلاحيات الفعلية:** منح الشخص ومنح دوره مجموعة بلا تكرار، ومعها المجلدات التي يبني فيها. الوراثة تبقى في `rbac.rs`.
5. **مولّد SQL:** يكتب نص المتصفح نفسه.

## ما تغيّر، ملفاً ملفاً

### المخزن (`crates/bi-store`)
* `migrations/011_roles.sql` (جديد): `roles` و`role_folders` و`role_projects` و`users.role_id`.
* `src/repos/roles.rs` (جديد): مستودع الأدوار المكتوبة.
* `src/repos/mod.rs`: تصدير المستودع.
* `src/repos/permissions.rs`: `for_user` تجمع منح الشخص ودوره، و`own` الجديدة تقرأ منح الشخص وحده.
* `src/repos/users.rs`: `create_with_role`، و`update` تأخذ `role_id`.
* `src/models.rs`: `User.role_id` و`UserPermissions.build_folders`.
* `src/error.rs`: `RoleInUse` و`InvalidInput`.
* `src/builder/generate.rs` و`condition_sql.rs` و`sql_text.rs` (جديدة): مولّد SQL.
* `src/builder/mod.rs`: تصدير `generate_sql`.
* `tests/builder_sql.rs` (جديد): حالات `cases.json` كلها، ورفض التعريف غير الصحيح.
* `tests/roles.rs` و`tests/role_common/mod.rs` (جديدان): المستودع والإسناد والحدود.
* `tests/role_permissions.rs` (جديد): اتحاد منح الشخص ودوره.
* `tests/roles_migration.rs` (جديد): `011` بعد `014` وقبله.
* `tests/split_migration.rs`: حُذفت جداول الأدوار البديلة من بياناته، لأن `011` صار موجوداً ويعمل فيه.
* `tests/db.rs` و`tests/users_sessions.rs`: الجداول الجديدة وتوقيع `update`.

### الخادم (`crates/bi-server`)، ما يلزم للبناء وحده
* `src/error.rs`: `role_in_use` رد 409، و`invalid_input` رد 422.
* `src/routes/admin/permissions.rs`: شاشة صلاحيات الشخص تقرأ `own`، فلا يظهر فيها ما جاء من الدور.
* `src/routes/admin/users.rs`: تمرّر `None` إلى `update` (انظر ما يلي).
* `src/rbac.rs` و`src/auth/{identity,signin}.rs` و`src/alerts/live_tests/states.rs` و`src/routes/admin/alerts/tests/rules.rs`: الاختبارات تتبع التوقيع والحقل الجديدين.

### خارج حدود الملف
* `frontend/src/i18n/ar.json` و`en.json`: سطر `errors.role_in_use` فقط. استثناء AGENTS.md و-4، لأن `check-rules` يُفشل رمز خطأ بلا ترجمة.

### الوثائق
* `docs/progress.md`: سطر المسار.
* `docs/reports/role-store.md`: هذا التقرير.

لا تغيير في `tools/metabase-import`، ولا مكتبة جديدة.

## كيف تحققت

### تطابق المولّد
* حالات `cases.json` الـ73 كلها حرفاً بحرف، واختبارها يفشل إن نقص عددها عن 73.
* مقارنة مرة واحدة لا تبقى في المستودع: 135,000 تعريف عشوائي مرّت على مولّد المتصفح (من ملفات TypeScript نفسها) ومولّد الخادم. 103,857 قبلها الاثنان وكتبا النص نفسه، بلا فرق واحد. 14,484 رفضها الاثنان. 16,659 قبلها الخادم ورفضها المتصفح، وكلها لقاعدة واحدة (السؤال الأول أدناه). ولا تعريف قبله المتصفح ورفضه الخادم.
* لم يُشغَّل الـSQL المولَّد على قاعدة MySQL حقيقية.

### ترتيبا الترحيل
* **بعد `014`:** قاعدة فيها كل الترحيلات إلا `011` (والاختبار يتأكد أن جدول الأدوار غير موجود)، ومدير ومشاهد بمنح، ثم تُفتح بـ`db::open`. المنح كما هي، و`role_id` فارغ، و`PRAGMA foreign_key_check` فارغ، ومدير مع `role_id` يُرفض.
* **قبل `014` في قاعدة جديدة:** دور بمنحة مجلد وقاعدة يُسند ويعمل، ومفتاح المجلد ما زال مفروضاً بعد إعادة بناء `folders`.
* **قبل `014` في قاعدة قديمة فيها بيانات:** اختبار `split_migration` يشغّل `011` ثم `014`، ويبقى صف منحة الدور.

### الأداء
* الصلاحيات استعلامان كما كانت، وقائمة الأدوار ثلاثة مهما كثرت، ولا استعلام داخل حلقة. `EXPLAIN QUERY PLAN` على استعلامي الصلاحيات يبحث بالفهرس في جداول المنح الأربعة.

## ما يحتاجه `role-server`

* **`bi_store::repos::roles`:** `list` و`get(id)` و`grants(role_id)` و`create(&RoleInput)` و`update(id, &RoleInput)` و`delete(id)`.
* **الأنواع:** `RoleInput { name, grants }`، و`RoleGrants { folders: Vec<RoleFolder { folder_id, can_build }>, databases: Vec<RoleDatabase { project_id }> }` (تُكتب JSON بشكل العقد، وتُفرد داخل جسم الدور)، و`WrittenRole { id, name, users, grants }`.
* **الأخطاء:** `Conflict` (409)، و`InvalidInput` (422، ومنها الدور رقم 101)، و`RoleInUse` (409)، و`NotFound` (404).
* **المستخدمون:** `users::create_with_role` و`users::update(pool, id, role, is_active, role_id)`. **`PUT /admin/users/:id` يمرّر `None` اليوم، فيجب أن يمرّر `role_id` من الجسم، وإلا حذف كل تعديل دورَ صاحبه.**
* **الصلاحيات:** `permissions::for_user` للفحص، و`permissions::own` للشاشة. و`from_role` من `roles::grants` حين يكون للمستخدم `role_id`، وإلا `RoleGrants::default()`.
* **"يبني":** `UserPermissions.build_folders` هي المجلدات الممنوحة بـ`can_build` وحدها. الوراثة تحتها في `rbac.rs`.
* **المولّد:** `bi_store::builder::generate_sql(&BuilderDef) -> Result<String, BuilderIssue>`. **يكتب تعبير العمود المحسوب كما هو،** فعلى الخادم رفض كل عمود محسوب ليس في البطاقة المحفوظة (`403 sql_not_allowed`) قبل استدعائه.
* **غير موجود في المخزن:** اسم الدور وحده لـ`/auth/me` (`roles::get` تقرأ المنح كلها)، واستعلام واحد لـ`GET /admin/folders/:id/viewers` (استدعاء `for_user` لكل مستخدم استعلام داخل حلقة).

## الفحوص

آخر تشغيل بعد دمج `main` (c4452a1):

| الفحص | النتيجة |
| --- | --- |
| `just check` | نجح: 1390 اختبار Rust، و1604 اختبارات واجهة، و`fmt` و`clippy -D warnings` و`typecheck` و`lint` و`build` و`check-rules` |
| `just mem` | لم يُشغَّل: يحتاج بناء `--release`، وهو ممنوع في هذا المسار لضيق القرص، وملف المسار لا يطلبه. المسار يمس استعلامي الصلاحيات في مسار التشغيل |
| `just test-db` | لم يُشغَّل: لا تغيير في المحرك |

## أسئلة مفتوحة

1. **الخادم أرخى من المتصفح في قاعدة واحدة:** ترتيب بعمود مع وجود تلخيص يرفضه المتصفح، ويقبله `validate` على الخادم، فيولّد SQL ترفضه MySQL وقت التشغيل مع `ONLY_FULL_GROUP_BY`. لا أثر أمني. الفرق معروف منذ `builder-sql` (تقريره البند 7)، ونص العقد "مرجع عمود حين لا تلخيص". لم أغيّره: تشديد `validate` يغيّر حفظ المدير وأداة النقل، وليس من هذا المسار. أقترحه مع `role-server`، لأنه أول من يولّد SQL من تعريف يرسله غير المدير.
2. **تكرار الاسم بلا حساسية لحالة الأحرف** يعتمد `COLLATE NOCASE` في مخطط العقد، وهو يطوي الحروف اللاتينية الأساسية وحدها، فيمكن وجود "Équipe" و"équipe" معاً. العربية بلا حالة أحرف.

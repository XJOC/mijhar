# تقرير: nav-store

المسار: `track/nav-store` (الخطة 2.26: المخزن والخادم للتنقل).

## ما تغيّر
* `crates/bi-store/migrations/010_navigation.sql` (جديد): `favorites` و`recent_views` و`app_settings` كما في العقد، و`board_layout = seamed`.
* `crates/bi-store/src/repos/settings.rs` (جديد): مفاتيح الإعدادات في enum (`SettingKey::BoardLayout`)، وقراءة وكتابة `board_layout`. قيمة مخزنة لا يعرفها `Layout` خطأ عند القراءة، وصف ناقص يقرأ `seamed`.
* `crates/bi-store/src/repos/favorites.rs` (جديد): `ids` و`add` و`remove` والحد 50. الإضافة جملة `INSERT … SELECT` واحدة تفحص العدد وتكتب، فطلبان عند الحد لا يمرّان معاً. المكرر عند الحد بلا خطأ.
* `crates/bi-store/src/repos/recent_views.rs` (جديد): `record` (إدراج أو تحديث ثم حذف ما بعد الثامن في معاملة واحدة) و`list`. وقت العرض بالمللي ثانية حتى لا يتساوى فتحان في ثانية واحدة.
* `crates/bi-store/src/repos/tree.rs` (جديد): `dashboards_in` (اللوحات مع `card_count` و`updated_at`) و`outlines_in` (المصغّرة بـ`ROW_NUMBER()` مقسّمة باللوحة، أول 12 بطاقة، وأول تبويب)، كل واحدة استعلام واحد لكل المجلدات عبر `json_each`.
* `crates/bi-store/src/repos/folders.rs`: `list_all` (استعلام واحد لكل المجلدات بدل استعلام لكل مشروع).
* `crates/bi-store/src/repos/dashboards.rs` و`models.rs`: خرج `layout` من `Dashboard` و`DashboardInput`. `update` يأخذ `folder_id` وينقل اللوحة.
* `crates/bi-server/src/routes/settings.rs` (جديد): `GET /settings` (أي مستخدم) و`PUT /admin/settings` (المدير)، والجسم `deny_unknown_fields`.
* `crates/bi-server/src/routes/me.rs` (جديد) و`routes/me/tests.rs`: `PUT` و`DELETE /me/favorites/:id` و`GET /me/recent`، ودالة `note_view` التي تسجّل فشل الكتابة ولا تفشل الطلب.
* `crates/bi-server/src/routes/access.rs` (جديد): `open_dashboard` (404 ثم 403) يستعملها `GET /dashboards/:id` والمفضلة وآخر ما فُتح، بدل نسخة ثالثة من الفحص.
* `crates/bi-server/src/routes/workspace.rs` و`workspace/nav_tests.rs` (جديد): الشجرة تقرأ بعدد ثابت من الاستعلامات، وكل لوحة فيها `card_count` و`updated_at` و`favorite` و`outline`.
* `crates/bi-server/src/routes/admin/dashboards.rs` و`dashboards/move_tests.rs` (جديد): `layout` خرج من الجسم والرد (المجهول يُرفض بـ422)، و`PUT` يحمل `folder_id` ومجلد غير موجود `422 invalid_input`.
* `crates/bi-server/src/routes/public/page.rs`: `layout` يُملأ من `board_layout`.
* `crates/bi-server/src/routes/dashboards.rs` و`explorer/mod.rs` و`explorer/params.rs`: تسجيل الفتح (اللوحة، وأول صفحة صفوف بلا بحث).
* `crates/bi-server/src/dates.rs`: `timestamp` مشتركة صارت مكان نسختين مكررتين في `admin/public_links.rs` و`admin/alerts/body.rs`.
* `crates/bi-server/src/log_capture.rs`: `Capture::start_for_threads` لعدّ استعلامات خيوط `sqlx` (تعمل على خيوطها لا على خيط الاختبار).
* `tools/metabase-import/src/plan.rs` و`report.rs` و`tests/import.rs`: سطور `layout` وحدها.
* `frontend/src/api/types.ts` و`api/navigation.ts` (جديد): الأنواع الجديدة (`WorkspaceDashboard` بحقوله، و`RecentView` و`Settings`)، وحذف `layout` من `Dashboard` و`NewDashboard` و`DashboardUpdate`، و`folder_id` في `DashboardUpdate`. النوع الجديد في ملف مستقل لأن `types.ts` تجاوز 350 سطراً.
* `frontend/src/features/dashboards/useBoardLayout.ts` (+ اختبار): قراءة `GET /settings` والرجوع إلى `seamed` حتى تصل.
* `frontend/src/features/editor/LayoutSection.tsx` و`layoutInput.test.ts`: حُذفا، وقائمة الشكل خرجت من `DashboardEditorPage.tsx`. `layoutInput.ts` بقي فيه `HEIGHT_LABEL` فقط. مفاتيح `layout.title` و`layout.label` و`layout.hint` حُذفت من `ar.json` و`en.json`، وبقي `layout.seamed` و`layout.spaced` لصفحة الإعدادات في `nav-browse`.
* `docs/progress.md` و`docs/reports/nav-store.md`.

## ملفات خارج القائمة المسموحة (وسببها)
حذف `layout` من نوع اللوحة كسر typecheck في ملفات تقرؤه أو تبني جسم `PUT` منه، فعدّلتها بأقل ما يلزم:
* `frontend/src/features/dashboards/DashboardContent.tsx`، و`editor/PreviewArea.tsx` و`PreviewBoard.tsx` و`TextPreview.tsx`، و`export/useDashboardExport.ts` و`export/pdf/job.ts`: يقرؤون الشكل من `useBoardLayout()` بدل `dashboard.layout`.
* `frontend/src/features/admin/dashboards/dashboardInput.ts` و`editor/filterInput.ts`: جسم `PUT` بلا `layout` ومعه `folder_id` (وإلا رفضه الخادم).
* `editor/NewCardFromTablePage.tsx` وملفات اختبار الواجهة: إزالة `layout` وإكمال حقول الشجرة في بيانات الاختبار.
* في الخادم: `routes/mod.rs` و`routes/admin/mod.rs` (تسجيل المسارات)، و`explorer/live_tests.rs`، و`crates/bi-store/tests/*` (اختبارات المخزن).
* `PROJECT_PLAN.md` لم يُعدَّل.

## الاختبار أولاً
كل شريحة بدأت باختبارها: اختبار الترحيل (`navigation_migration.rs`: `board_layout` والحذف المتتالي و`PRAGMA foreign_key_check` وفحوص النوع والطول)، و`settings.rs` و`favorites.rs` و`recent_views.rs` و`tree.rs` في المخزن، و`routes/settings.rs` و`me/tests.rs` و`move_tests.rs` و`nav_tests.rs` في الخادم. الأخير يعدّ استعلامات طلب الشجرة من سجل `sqlx` على مجمّع بخيوط مسمّاة: العدد نفسه مع 5 لوحات ومع 51 لوحة ومجلد ثانٍ.

## حجم رد الشجرة (مخزن التجربة، 13 لوحة، 6 مشاريع)
* قبل: 1373 بايتاً (`id` و`title` لكل لوحة). حُسب من الرد الجديد بحذف الحقول الجديدة، لأن ترتيب الحقول والتنسيق المضغوط واحد.
* بعد: 4033 بايتاً (زيادة 2660 بايتاً، نحو 205 بايتاً للوحة، والمصغّرة أكبرها بحدها 12 ثلاثية).
* جُرّب على نسخة من `target/trial.db` في مجلد الجلسة المؤقت، وخادم على 8211 ببناء `dev-login`: فتح لوحتين ثم `GET /me/recent` أعاد اللوحتين الأحدث أولاً، والمفضلة ظهرت في الشجرة، و`PUT /admin/settings` أعاد `{"board_layout":"spaced"}`. أُوقف الخادم وحُذفت النسخة.

## الفحوص
* `just check` كاملاً بعد آخر `git merge main` ("Already up to date"): نجح (`check-rules` واختبارها الذاتي، و`cargo fmt` و`clippy -D warnings` و`cargo test --workspace`، و`typecheck` و`lint` و`vitest` (1430 اختباراً) و`build`). بعد الدمجين الأخيرين من `main` فشل `typecheck` في ثلاثة ملفات اختبار جاءت من `alert-web` و`nav-shell` (`cardIndex.test.ts` و`DashboardsTree.test.tsx` و`treeModel.test.ts`) لأن بياناتها تحمل `layout` أو شجرة بالشكل القديم، فأُكملت حقولها. وتعارض في `docs/progress.md` و`currentProject.test.ts` حُلّ بإبقاء سطري الطرفين.
* `just test-db` بـ`MYSQL_PORT=33541 MARIADB_PORT=33542 POSTGRES_PORT=33543 COMPOSE_PROJECT_NAME=mijhar-nav-store`: نجح على MySQL وMariaDB وPostgreSQL، ومنه الاختبار الحي الجديد `opening_a_table_is_noted_but_paging_and_searching_are_not` (يسجّل فتح الجدول ولا يسجّل الصفحة الثانية ولا البحث ولا جدولاً غير موجود). المنفذ 33543 لم يكن محجوزاً لي، فاخترته لأنه غير مستعمل في `docs/tracks` ولا في Docker.
* `just mem`: لم يُشغَّل، فالمسار لا يمس مسار الاستعلام على قواعد المشاريع.

## افتراضات وأسئلة مفتوحة
* `card_count` يعدّ بطاقات لا تكون `text` ولا `heading`. و`outline` يضم كل الأنواع بما فيها النص والعنوان (تُرسم كمستطيلات)، لأن العقد لا يستثني.
* "أول صفحة صفوف بلا بحث" نُفّذت حرفياً: `page=1` بلا `search`. صفحة أولى مرتبة أو مفلترة تُحسب فتحاً.
* تسجيل الفتح بعد نجاح الاستعلام (جدول غير موجود أو مصدر معطل لا يُسجَّل)، وفي اللوحة بعد فحص الصلاحية.
* `POST /admin/dashboards` بمجلد غير موجود بقي `404` كما كان، و`PUT` أصبح `422` حسب العقد.
* `viewed_at` مخزن بالمللي ثانية ويخرج من الـAPI بالثانية ("2026-12-09 10:00:00").
* `filters[].range_to` (الخطة 2.26) ليس من شرائح هذا المسار، فلم يُنفَّذ.
* مفاتيح `layout.seamed` و`layout.spaced` باقية بلا استعمال حتى تُبنى صفحة الإعدادات.

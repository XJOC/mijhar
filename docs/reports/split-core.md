# تقرير إغلاق: split-core

المسار: `track/split-core`. الهدف (الخطة 2.31): المشروع صار مجلداً جذراً تحته مجلدات متداخلة، وقاعدة البيانات كيان مستقل تختاره كل بطاقة. ترحيل واحد (`014_split.sql`)، ولا مكتبة جديدة، ولا تغيير في العقد.

## ما صار يعمل

1. **الترحيل:** كل بطاقة استعلام تأخذ قاعدتها، وكل مشروع فيه مجلدات يصير مجلداً جذراً، والمنح تنتقل إلى المجلدات والقواعد. من كان يرى شيئاً ما زال يراه.
2. **المخزن:** مجلدات متداخلة حتى 20 مستوى و5,000 مجلد، بلا دورات، ولا يُحذف مجلد فيه شيء ولا قاعدة لها بطاقات.
3. **الصلاحيات:** القواعد الثلاث في `rbac.rs` وحده: الرؤية تُورث من المجلد، وتشغيل البطاقة لمن يرى لوحتها وقاعدتها مفعّلة، وتصفح الجداول منحة على القاعدة.
4. **الـAPI:** شجرة `{projects, databases}`، ونقل المجلدات، وصلاحيات المجلد والقاعدة.
5. **أداة النقل:** تعمل: مجلد جذر باسم القاعدة، والمجموعات تحته. ويشمل ذلك التنبيهات والتقارير التي أضافها `main` أثناء المسار.
6. **الواجهة:** قائمة جانبية متداخلة، وصفحة لكل مجلد، ونقل بنافذة شجرة، وشاشة صلاحيات جديدة، واختيار القاعدة في محرر البطاقة.
7. **الوثائق:** `PRODUCT.md` و`DESIGN.md` و`docs/design/navigation.md`.

## ما تغيّر، ملفاً ملفاً

### المخزن (`crates/bi-store`)
* `migrations/014_split.sql` (جديد): الترحيل، وفي آخره حارس يلغيه كله إن بقي مفتاح أجنبي مكسور.
* `src/folder_tree.rs` (جديد): الشجرة في الذاكرة: الأبناء والمسار والمشروع والعمق، وحدّا 20 و5,000.
* `src/lib.rs`: تصدير الوحدة الجديدة.
* `src/models.rs`: `Folder` بـ`parent_id`، ومنحتا المجلد والقاعدة، و`project_id` في البطاقة فارغ للنص والعنوان وحدهما.
* `src/repos/folders.rs`: الإنشاء والتعديل والنقل والحذف بقواعد الشجرة.
* `src/repos/permissions.rs`: منح المجلد والقاعدة وسحبهما وقراءتها.
* `src/repos/projects.rs`: قاعدة لها بطاقات لا تُحذف.
* `src/repos/widgets.rs`: قاعدة البطاقة تُحفظ كما وصلت.
* `src/repos/public_links.rs`: اسم المشروع هو اسم المجلد الجذر.
* `src/widget_rules.rs`: بطاقة الاستعلام تلزمها قاعدة.
* `tests/split_migration.rs` (جديد): اختبار الترحيل على قاعدة فيها كل الحالات، ومنها الأدوار.
* `tests/permissions.rs` و`tests/projects_folders.rs` و`tests/widget_project.rs`: أعيدت كتابتها للشكل الجديد.
* `tests/migrations.rs`: اختبار الترحيل 006 يقارن عند 013، لأن 014 يعيد بناء المجلدات.
* بقية `tests/`: تتبع الأشكال الجديدة فقط (`alerts`, `common`, `dashboard_with_tabs`, `dashboards`, `db`, `favorites`, `public_links`, `query_logs`, `reports`, `tabs`, `tree`, `visual_config`, `widget_builder`, `widget_rules`, `widgets`).

### الخادم (`crates/bi-server`)
* `src/rbac.rs`: `FolderAccess` و`run_check` و`can_browse` باختبارات جدولية. حُذف شرط منحة مشروع البطاقة (الخطة 2.13).
* `src/routes/access.rs`: الشجرة والمنح تُقرأ مرة لكل طلب.
* `src/routes/card.rs` و`widgets.rs`: البطاقة تعمل على قاعدتها، والقاعدة المعطّلة ترفض.
* `src/routes/workspace.rs`: الشجرة الجديدة.
* `src/routes/workspace/split_tests.rs` (جديد): بعد الترحيل يعيد الـAPI لكل مستخدم ما كان يعيده قبله.
* `src/routes/workspace/nav_tests.rs`: عدد الاستعلامات ثابت مع زيادة المجلدات واللوحات.
* `src/routes/admin/folders.rs`: قائمة مسطّحة، وإنشاء ونقل، و`409 not_empty`.
* `src/routes/admin/permissions.rs` و`admin/mod.rs`: مسارات المنح الجديدة.
* `src/routes/admin/widgets.rs`: `project_id` مطلوب لبطاقة الاستعلام.
* `src/routes/admin/dashboards.rs` و`me.rs` و`filter_values.rs` و`explorer/mod.rs`: المكان من المجلد، والقاعدة من البطاقة، والمستعرض بمنحة القاعدة.
* `src/routes/export/{mod,cards,words}.rs`: التصدير بالقاعدة الجديدة، وسطر "القاعدة معطّلة".
* `src/routes/mod.rs`: `access` صارت `pub(crate)`.
* `src/error.rs`: حُذف رمز `project_permission_required`.
* `src/mail/audience.rs` و`admin/recipients.rs`: المستلم من يرى المجلد.
* `src/reports/{load,compose}.rs` و`alerts/{notify,draft,run}.rs`: "من مشروع" في البريد هو المجلد الجذر.
* `src/test_support/fixtures.rs` (جديد، فُصل من `mod.rs`)، و`cards.rs` و`reports.rs` و`mod.rs`: بيانات الاختبار بالشكل الجديد.
* بقية الاختبارات و`cleanup.rs` و`query/slot.rs` (أقسام اختبار فيهما): تتبع الأشكال الجديدة فقط.

### أداة النقل (`tools/metabase-import`)
* `src/store.rs`: جذر باسم القاعدة، والمجموعات تحته، و`root_of` مشتركة مع البريد.
* `src/mailings/store.rs`: تجد اللوحة تحت جذر قاعدتها.
* `src/mailings/board.rs` و`plan.rs`: توقيع تحويل البطاقة الجديد.
* `src/convert.rs`: كل بطاقة تحمل قاعدتها.
* `src/plan/cards.rs` و`plan/project.rs` و`tests/`: تتبع الأشكال الجديدة.

### الواجهة (`frontend/src`)
* `api/types.ts` و`api/navigation.ts`: أنواع الـAPI الجديدة.
* `App.tsx` و`features/workspace/lazyPages.tsx`: `/projects/:id` تتحول إلى `/`.
* `components/form.tsx`: اسم مسموع لمربع الاختيار.
* `features/workspace/treeModel.ts`: الشجرة تكرارية: المسارات والتصفية وأثر الموقع.
* `features/workspace/FolderBranch.tsx` (جديد) و`ProjectsTree.tsx` و`TreeRows.tsx` و`navStyles.ts`: المجلدات المتداخلة في القائمة.
* `features/workspace/{DataTree,DataGuard,Sidebar,Favorites,currentProject,useDashboardCrumbs}` و`data/*`: القواعد من `databases` والمكان من المسار. حُذف `browsable.ts`.
* `features/browse/{FolderMapPage,FolderGroup}.tsx` و`FolderHead.tsx` و`FolderBody.tsx` و`folderMenu.ts` و`RenameFolder.tsx` (الثلاثة الأخيرة ومعها `FolderHead` جديدة): صفحة المجلد. حُذفت `ProjectMapPage.tsx`.
* `features/browse/{MoveDialog,MoveHost,moveModel}`: النقل بنافذة شجرة.
* `features/browse/{HomePage,HomeRecent,Strips,ConfirmStrips,editing,useBrowseActions,browseModel,DashboardTitleControls}`: "مشروع جديد" وأفعال المجلد في أي مستوى.
* `features/admin/permissions/`: `FolderGrantTree.tsx` و`DatabaseGrants.tsx` (جديدان) و`PermissionsPage.tsx` و`permissionInput.ts`. حُذف `FolderGrants.tsx` و`ProjectGrantCard.tsx`.
* `features/admin/projects/folderInput.ts` و`admin/adminQueries.ts` و`admin/links/LinkRow.tsx`: أجسام الطلبات واسم المكان.
* `features/admin/alerts/` و`features/admin/reports/` و`features/mail/recipients.ts`: المكان مسار مجلدات، وأهلية المستلم بالمجلد وحده. حُدّثت معها اختبارات جاءت من `main`، وحُذف منها اختبار منحة مشروع البطاقة لأن القاعدة نفسها أُلغيت.
* `features/dashboards/cardDatabase.ts` (جديد، بدل `widgetProject.ts`)، و`cardKind.ts`، و`WidgetCard` و`WidgetHeader` و`TabBoard` و`DashboardContent` و`share/*`: اسم قاعدة البطاقة.
* `features/editor/startingDatabase.ts` (جديد)، ومحرر البطاقة وملفاته: "قاعدة البيانات" بدل "المشروع"، والافتراضية آخر ما استُعمل.
* `i18n/ar.json` و`en.json`: المفاتيح الجديدة، وصياغة "القاعدة" حيث كانت "المشروع"، وحذف مفاتيح منحة المشروع.
* الاختبارات بجانب هذه الملفات: محدّثة أو جديدة.

### الوثائق
* `PRODUCT.md`: المشاريع مجموعات، والقواعد مستقلة، والمنح على المجلدات والقواعد.
* `DESIGN.md`: القائمة وصفحة المجلد والصلاحيات، وصياغة "القاعدة" في الأسطر التي تنقل نص الواجهة.
* `docs/design/navigation.md`: الشجرة وصفحة المجلد والمسارات.
* `docs/progress.md`: صف المسار.

## الأداء

* **الشجرة** (بناء release على macOS، بلا ضغط، 500 مجلد بعمق 6، و2,000 لوحة، و8,000 بطاقة، قبل دمج `main`):

| المستخدم | حجم الرد | الزمن الوسيط | الأقصى |
| --- | --- | --- | --- |
| مسؤول (500 مجلد، 2,000 لوحة) | 454,851 بايت | 21.3 ms | 25.5 ms |
| مشاهد (233 مجلداً، 824 لوحة) | 190,325 بايت | 9.8 ms | 12.3 ms |

* المجلدات تُقرأ باستعلام واحد، والشجرة والمنح مرة لكل طلب.

## نتائج الفحوص (البند د)

| الفحص | النتيجة |
| --- | --- |
| `just check` (check-rules وfmt وclippy `-D warnings` واختبارات Rust وtypecheck وlint واختبارات الواجهة وbuild)، بعد آخر دمج لـ`main` | نجح: 1366 اختبار Rust، و1604 اختبارات واجهة (206 ملفات) |
| `just test-db` (بالمنافذ 33571 إلى 33573) | نجح: 1991 اختباراً. شُغّل بعد دمج `main` الأول، وما وصل بعده واجهة ووثائق فقط |
| `just mem` (المنفذ 8241) | نجح قبل دمج `main`: 13.4 MB عند البدء، و84.9 MB بعد الدفعة، و14.0 MB بعد 60 ثانية (الحد 50)، و216 طلباً بالرد المتوقع. على macOS فهو مؤشر فقط. شُغّل بنسخة معدّلة من `scripts/mem-load.sh`، انظر أدناه |
| فحص بالعين (خادم 8241 وVite 5281) | تم بعرض 1440 و390، والصور في `docs/reports/split-core/`. قبل دمج `main` |

**الترحيل على مخزن قديم:** كتب خادم ما قبل المسار مخزناً (على الترحيلات 001 إلى 010، لأن 011 إلى 013 ليست على `main`) فيه مستخدم بـ`all_folders` وآخر بمجلد واحد. بعد الترحيل رأى كل منهما اللوحات والجداول نفسها، ولم يبق مفتاح أجنبي مكسور.

**الاختبار الفاشل أولاً:** تأكدت منه للترحيل وحده (الاختبارات الأربعة تفشل دون `014` وتنجح معه). بقية الشرائح كتبت فيها الكود ثم الاختبارات، خلافاً لملف المسار.

## يلزم من يدير المشروع

1. **`just mem` يفشل على `main` حتى تُعدَّل ثلاثة أسطر** في `scripts/mem-load.sh` (خارج ملفات المسار فلم ألمسه):
   * السطران 93 و135: يضاف `\"project_id\":$project` إلى جسم البطاقة.
   * السطر 110: يصير جسم المجلد `{\"parent_id\":null,\"name\":\"mem\",\"sort_order\":0}`.
2. **سلوك تغيّر بحكم العقد:** مجلدات قاعدة معطّلة ولوحاتها صارت تظهر للمشاهدين (بطاقاتها تقول "القاعدة معطّلة"). ومن يرى لوحة يشغّل بطاقاتها أياً كانت قاعدتها.
3. **لمحادثة الأدوار:** القواعد في `rbac.rs` (`FolderAccess` و`run_check` و`can_browse`)، و`UserPermissions` صارت `{folders, databases}`، و`014` لا يفعل بالأدوار إلا إبقاء صفوف `role_folders`.
4. **تغييرات الـAPI:** `GET /admin/folders` بلا `?project_id`، وأجسام المجلد تلزمها `parent_id`، وبطاقة الاستعلام تلزمها `project_id`، ورمز `project_permission_required` حُذف.

## الافتراضات والأسئلة المفتوحة

* **ثغرة في العقد:** القسم 8 يقول إن `widgets[].project_id` رقم دائماً، وهو `null` في بطاقتي النص والعنوان.
* **زيادة على العقد في الترحيل:** منحة مجلد بلا منحة على مشروعه (لم تكن تُظهر شيئاً) تُحذف، كي لا تمنح رؤية جديدة.
* مشروع بلا مجلدات لا يأخذ مجلداً جذراً، كما في العقد.
* أداة النقل تجد المشروع باسم القاعدة: قاعدتان بالاسم نفسه تتشاركانه، وإعادة تسميته تنشئ آخر في النقل التالي. النقل الكامل للمجموعات في `split-import`.

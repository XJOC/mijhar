# تقرير إغلاق: web-clean

## الحالة
الشرائح الثلاث منفّذة، لكل واحدة commit، والاختبار الفاشل قبل التعديل في كل منها:
1. `0c6e2c8`: اللوحة بلا عمود الاستعلام وبلا تحديد للبطاقات. اللوحة بعرض الشاشة للمدير كما للمشاهد.
2. `000273e`: "تعديل البطاقة" بدل "عرض الاستعلام" في أدوات البطاقة وقائمة "⋯"، وهو رابط إلى محرر البطاقة للمدير وحده.
3. `dfd2305`: الخطأ جملة عربية وحدها في كل مكان، والمحرر منه. "فتح في المحرر" للمدير في حالتي الخطأ والفراغ.

وcommit رابع صغير بعد التحقق البصري: `f2ae1f9` يجعل قلم "تعديل البطاقة" في معاينة المحرر باهتاً مثل التحديث وCSV بجانبه، لأنه لا يعمل هناك.

لا تغيير في الـAPI: الخادم ما زال يرسل `code`، والواجهة تترجمه إلى جملة عربية عبر `errorMessage` كما كانت.

## ما تغيّر
* `frontend/src/features/dashboards/DashboardScreen.tsx`: حُذف العمود الجانبي ولوحه السفلي وحالة التحديد. صار عمود واحد بعرض الصفحة. المدير يُعرف من دوره في `useMe()` لا من وجود `sql_query` في البطاقات، فلا يبقى `sql_query` خارج المحرر. يمرّر لكل بطاقة عنوان محررها للمدير.
* `frontend/src/features/dashboards/DashboardScreen.test.tsx` (جديد): المدير يرى اللوحة بلا `<aside>` وبلا أي نص من SQL البطاقات، ولا تحديد، وكل بطاقة فيها رابط محررها. المشاهد بلا روابط محرر.
* `frontend/src/features/dashboards/WidgetCard.tsx`: حُذف التحديد بالنقر و`data-selected` و`cursor-pointer` وحلقة اللون. `cellFrame(layout)` صارت بلا معامل التحديد.
* `frontend/src/features/dashboards/WidgetHeader.tsx`: حُذف معامل `selected`. أداة "تعديل البطاقة" تُرسم رابطاً (`Link`) بمقاس أزرار البطاقة 26px، وتبهت في معاينة المحرر.
* `frontend/src/features/dashboards/cardTools.ts`: الأداة صارت نوعين: رابط (`LinkTool`، تعديل البطاقة) وفعل (`ActionTool`، تحديث وCSV). حُذف `pressed`. دالة `cardEditorPath` تبني عنوان المحرر `/admin/widgets/<id>?dashboard=<id>`، وهو العنوان نفسه الذي كان يبنيه زر "فتح في المحرر" في العمود المحذوف.
* `frontend/src/features/dashboards/cardTools.test.tsx`: الترتيب الجديد للمدير، ورابط التعديل وعنوانه، و`cardEditorPath`.
* `frontend/src/features/dashboards/CardMenu.tsx`: صف "تعديل البطاقة" في القائمة رابط بالشكل نفسه (44px، أيقونة ونص)، والباقي أزرار كما كانت. حُذف `aria-pressed`.
* `frontend/src/features/dashboards/CardStates.tsx`: حُذف سطر رمز الخطأ. مكوّن `OpenInEditor` يضع رابط "فتح في المحرر" في حالتي الخطأ والفراغ للمدير، بالشرط القديم نفسه (ليس في بطاقة KPI، وفي الفراغ فقط حين لا فلاتر مطبقة). "إعادة المحاولة" كما هي.
* `frontend/src/features/dashboards/CardStates.test.tsx`: خطأ `query_timeout` يعرض جملته ولا يظهر الرمز، ورابط المحرر للمدير لا للمشاهد في الخطأ والفراغ.
* `frontend/src/features/dashboards/inspector/` (حُذف كله): `Inspector.tsx` و`InspectorBody.tsx` و`ResultPreview.tsx` و`SqlBlock.tsx` و`sqlHighlight.ts` واختباراها. لا أحد يستعملها بعد الحذف؛ محرر SQL له تلوينه الخاص في `sqlEditorSetup.ts`.
* `frontend/src/components/ErrorState.tsx`: حُذف `ErrorCode` واستعماله.
* `frontend/src/components/ErrorState.test.tsx`: خطأ `query_timeout` يعرض جملته بلا الرمز.
* `frontend/src/features/editor/QueryPanel.tsx`: حُذف سطر رمز الخطأ تحت SQL.
* `frontend/src/features/editor/PreviewCard.tsx`: حُذف سطر رمز الخطأ من بطاقة المعاينة. وتعديلان اضطراريان سببهما الشريحتان 1 و2 (انظر الافتراضات).
* `frontend/src/features/editor/PreviewBoard.tsx`: تعديل اضطراري واحد: `cellFrame(layout)` بدل `cellFrame(layout, false)`.
* `frontend/src/features/editor/PreviewCard.test.tsx` (جديد): المعاينة وشريط التشغيل بلا `query_timeout`، والقلم باهت في المعاينة.
* `frontend/src/i18n/ar.json`: حُذفت مفاتيح `inspector.*` كلها (25)، و`widget.show_sql`، و`state.error_code`. أُضيف `widget.edit` ("تعديل البطاقة") و`widget.open_editor` ("فتح في المحرر").
* `docs/reports/web-clean/*.png`: 8 صور قبل وبعد.
* `docs/reports/web-clean.md`: هذا التقرير.

## الاختبارات التي تغيّرت أو حُذفت
* **تغيّر توقعها بقرار المالك:** في `cardTools.test.tsx` كان الاختبار "قائمة المدير فيها الاستعلام ثم التحديث ثم CSV"، وصار "تعديل البطاقة ثم التحديث ثم CSV". واختبار "الأدوات المشغولة" صار يقرأ `disabled` من أدوات الفعل وحدها، لأن الرابط لا يُعطَّل. والرسم داخل `MemoryRouter` لأن القائمة فيها رابط.
* **حُذفت مع الكود الذي تغطيه:** `inspector/ResultPreview.test.tsx` (اختبار واحد) و`inspector/sqlHighlight.test.ts` (3 اختبارات). يغطيان معاينة النتيجة وتلوين SQL في العمود المحذوف، ولا يستعمل غيره هذين الملفين.
* لا اختبار حُذف لغير ذلك، ولا `skip`.
* العدد: كان 311 اختباراً في 46 ملفاً، وصار 318 في 46 ملفاً (حُذف 4، وأُضيف 11).

## الفحوص
| الفحص | النتيجة |
| --- | --- |
| الاختبار الفاشل أولاً | الشريحة 1: اختباران فشلا (`<aside` و`data-selected` موجودان). الشريحة 2: 3 اختبارات في `cardTools.test.tsx` و1 في `DashboardScreen.test.tsx` فشلت. الشريحة 3: 5 اختبارات فشلت (الرمز ظاهر ورابط المحرر غائب). اختبار القلم الباهت فشل قبل تعديله. ثم نجحت كلها. |
| البحث عن `sql_query` في `frontend/src` | خارج `features/editor/` و`api/types.ts` لا يوجد. |
| البحث عن `error.code` في `frontend/src` | يبقى في `ErrorState.tsx` (اختيار جملة "غير موجود") و`ExplorerQueryView.tsx` و`api/`، كلها لاختيار النص لا لعرض الرمز. لا يُعرض رمز في أي مكان. |
| كاشف Impeccable (`detect --json frontend/src`) | `[]`. |
| المفاتيح غير المستعملة في `ar.json` | القائمة بعد التعديل مطابقة لما في `main` قبله (10 مفاتيح قديمة لم يضفها هذا المسار). |
| `just check` بعد دمج `main` | exit 0. `check-rules --self-test` و`check-rules`: OK. `cargo fmt --check` و`clippy -D warnings`: نجحا. `cargo test --workspace`: 22 مجموعة، 461 نجاح و0 فشل و0 متجاهل. الواجهة: `typecheck` و`lint` نجحا، و`vitest` 318 اختباراً في 46 ملفاً، و`build` نجح. |
| `just test-db` و`just mem` | لم يُشغَّلا: المسار لا يمس `crates/` ولا مسار الاستعلام. |

## التحقق البصري

### البيئة
* MySQL 8.4 من `scripts/test-db.compose.yml`، باسم compose `mijhar-clean-db` والمنفذ 33321. قاعدة `shop` فيها `customers` (10 عملاء في 7 مدن) و`orders` (1500 طلب، `DECIMAL(14,2)`)، والمستخدم `reader` بصلاحية `SELECT`.
* الخادم `cargo run -p bi-server --features dev-login` مبني في `../target` بعد `cargo clean -p bi-engine -p bi-store -p bi-server -p metabase-import`، على `127.0.0.1:8133` و`PUBLIC_URL=http://web-clean.localhost:5195`، وقاعدة SQLite مؤقتة خارج المستودع.
* الواجهة `DEV_API_PROXY=http://127.0.0.1:8133 npx vite --host 127.0.0.1 --port 5195`.
* لوحة "لوحة المبيعات" (`seamed`، وفلتر المدينة) فيها 4 مؤشرات، وخطي، وقائمة أعمدة، وجدول، وبطاقة "الطلبات المتقاطعة" بضرب ذاتي يتجاوز مهلة المشروع (2500ms) فتعود `504 query_timeout`.
* الصور من Chrome بلا واجهة (Playwright، المسار المحدد في الذاكرة)، بالوضع الداكن، بعد `document.fonts.ready` و`document.fonts.check('600 16px Alyamama')`، وبعد انتهاء كل هياكل التحميل. بحجم الشاشة لا الصفحة.

### الصور (`docs/reports/web-clean/`)
| الموضوع | قبل | بعد |
| --- | --- | --- |
| لوحة يراها المدير 1440x900 | `before-1440-dark.png` | `after-1440-dark.png` |
| بطاقة في حالة خطأ يراها المدير 1440x900 | `before-1440-error-dark.png` | `after-1440-error-dark.png` |
| قائمة "⋯" للمدير 390x844 | `before-390-menu-dark.png` | `after-390-menu-dark.png` |
| المحرر بخطأ `query_timeout` 1440x900 (زيادة على المطلوب) | `before-1440-editor-error-dark.png` | `after-1440-editor-error-dark.png` |

أكبر صورة 129 KB.

### ما رأيته
* **قبل:** عمود 360px في جهة البداية فيه SQL البطاقة المحددة ونتيجتها وزر "حذف البطاقة"، وأول بطاقة محاطة بحلقة اللون، وأداة `<>` مضغوطة فيها. بطاقة الخطأ تكتب "رمز الخطأ: query_timeout" تحت الجملة، وزراها "إعادة المحاولة" و"عرض الاستعلام". قائمة "⋯": عرض الاستعلام، تحديث، تصدير CSV. المحرر يكتب الرمز مرتين: تحت SQL وفي بطاقة المعاينة.
* **بعد:** اللوحة بعرض الصفحة كلها، بلا حلقة لون. أدوات كل بطاقة: القلم ثم التحديث ثم CSV. بطاقة الخطأ: الجملة وحدها، ثم "إعادة المحاولة" و"فتح في المحرر". قائمة "⋯": تعديل البطاقة (بأيقونة القلم)، تحديث، تصدير CSV. المحرر: الجملة وحدها في المكانين، والقلم في المعاينة باهت مثل جاريه.
* **فحوص من المتصفح** (سكربت مؤقت خارج المستودع):
  * المدير: 8 روابط "تعديل البطاقة"، كل واحد إلى `/admin/widgets/<id>?dashboard=1`. لا `<aside>`، ولا كلمة `SELECT` في نص الصفحة.
  * النقر على قلم "المبيعات الشهرية" فتح `/admin/widgets/5?dashboard=1`.
  * عند 1024px (حيث كان اللوح السفلي) النقر على خلية لا يفتح شيئاً ولا يغيّر العنوان.
  * مشاهد بصلاحية على المشروع: قائمة "⋯" فيها تحديث وتصدير CSV فقط، ولا رابط إلى `/admin/`.
* لا خطأ في سجل المتصفح إلا `504` لبطاقة المهلة، وهو المقصود.

## الافتراضات
1. **من المدير؟** صار من `useMe().data?.role === 'admin'`، كما في `AdminGuard` و`SectionNav`، بدل استنتاجه من وجود `sql_query`. أثر جانبي صغير: لوحة بلا بطاقات صار المدير يرى فيها زر "تعديل" اللوحة، وكان يختفي لأن لا بطاقة تحمل SQL.
2. **تعديلات اضطرارية في `features/editor/`** خارج سطر رمز الخطأ: معاينة المحرر ترسم البطاقة بأجزاء اللوحة نفسها، فلما حُذف معامل التحديد وتغيّر اسم `onShowSql` لزم تعديل مواضع الاستدعاء: `PreviewBoard.tsx` (`cellFrame`)، و`PreviewCard.tsx` (`cellFrame`، وحذف `selected={false}`، و`editTo: ''` بدل `onShowSql` في الأدوات الخاملة). كلها في ملفات مسموحة للمسار، ولا تغيّر سلوك المحرر. البديل كان إبقاء معاملات لا يستعملها أحد.
3. **أيقونة "تعديل البطاقة":** `edit` (القلم) الموجودة، نفسها التي في زر "تعديل" اللوحة.
4. **الرابط في معاينة المحرر** عنوانه فارغ (`editTo: ''`)، لأنه خامل هناك (`inert`) ولا يُنقر.
5. **"فتح في المحرر" في الفراغ والخطأ** بالشروط القديمة لزر "عرض الاستعلام": لا يظهر في بطاقة KPI، وفي الفراغ يظهر فقط حين لا فلاتر مطبقة (حين تكون مطبقة يظهر "مسح الفلاتر").
6. **حذف البطاقة** كان في العمود المحذوف. ما زال متاحاً في محرر اللوحة (`WidgetRow.tsx`).

## الأسئلة المفتوحة
1. **أيقونة `sql` في `frontend/src/components/icons.tsx` لم يعد يستعملها أحد.** الملف خارج حدود المسار، فلم أحذفها.
2. **`frontend/src/features/editor/WidgetRow.tsx`** يبني عنوان المحرر بنفسه، وهو نفس `cardEditorPath` في `cardTools.ts`. لم ألمسه لأن تعديل المحرر هنا محصور في سطر الخطأ. يمكن لمسار `multi-project-web`، وهو يعدّل المحرر، أن يستعمل الدالة.
3. **`DESIGN.md`** ما زال يصف التحديد (Inset Selection Rule) والعمود الجانبي في فقراتهما، مع ملاحظة "Removed" في "Not built in v1". الملف ممنوع على هذا المسار؛ إن أراد المالك حذف الوصف فهو لمسار وثائق.
4. نقطة التوقف `max-sheet` في `tokens.css` كان تعليقها يذكر أن العمود يصير لوحاً سفلياً تحتها. ما زالت مستعملة في المحرر والإطار، لكن التعليق صار قديماً. `tokens.css` ممنوع على هذا المسار.

## الدمج
* `git merge main` (`c0a37cd`) جلب خطة 2.13 و2.14، ومسارات `multi-project-*` و`design-clean` في `docs/tracks/`، و`import-filter-alias` في `tools/metabase-import/`. بلا تعارض، ولا شيء منها في `frontend/`.
* قبل `just check`: `cargo clean -p bi-engine -p bi-store -p bi-server -p metabase-import` في المجلد المشترك، لأن مساراً آخر قد بنى فيه.
* `just check` بعد الدمج: الجدول أعلاه.
* بعد commit هذا التقرير: `git status --short` فارغ، ثم `merge --ff-only track/web-clean` من مجلد `main`.

## التنظيف
يُنفَّذ بعد نجاح `--ff-only` مباشرة:
* إيقاف الخادم (المنفذ 8133) وVite (المنفذ 5195) برقم العملية.
* `docker-compose -p mijhar-clean-db down -v` لحاوية MySQL وشبكتها. لم أنشئ صورة (`mysql:8.4` كانت موجودة).
* حذف `frontend/node_modules` (من `npm ci`) و`frontend/dist` (من `npm run build`) داخل الـworktree.
* لا `target/` داخل المسار: البناء في المجلد المشترك `../target` (debug فقط)، ولا بناء `--release`، ولا أحذف المجلد المشترك.
* الملفات المؤقتة (قاعدة SQLite، ونسخة الخادم، والسكربتات) في مجلد الجلسة المؤقت خارج المستودع.

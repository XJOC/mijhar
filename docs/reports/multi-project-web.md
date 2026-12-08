# تقرير إغلاق: multi-project-web

## الحالة
الشرائح الثلاث منفّذة. محرر البطاقة يختار المشروع، واللوحة تعرض البطاقة الممنوعة داخلها وبقية اللوحة تعمل، والمدير يرى اسم مشروع البطاقة حين يختلف عن مشروع اللوحة. `just check` نجح بعد دمج `main` (وفيه `multi-project-store` و`web-clean` و`multi-project-import`).

* `4938e53` الشريحة 1: محرر البطاقة.
* `689847c` الشريحة 2: اللوحة.
* `f3771cc` دمج `main` بعد دخول `multi-project-store` و`web-clean`.
* `cef7e4c` صور التحقق في المتصفح.
* `58a6684` دمج `main` بعد دخول `multi-project-import`.

## ما تغيّر
* `frontend/src/api/types.ts`: `project_id: number` في `WidgetUpdate` (ومنه `NewWidget`). الحقل في `Widget` أضافه `multi-project-store`، وأبقيت تعريفه الواحد وتعليقه عند الدمج.
* `frontend/src/api/errors.ts`: `isForbidden(error)` للرد `403`، بجانب `isUnauthenticated`.
* `frontend/src/features/editor/widgetInput.ts`: `WidgetForm` يحمل `project_id`. `EMPTY_WIDGET` صار `emptyWidget(projectId)` لتبدأ البطاقة الجديدة على مشروع اللوحة. `widgetToForm` يفتح البطاقة على مشروعها، والحفظ (`POST` و`PUT`) يرسل `project_id`.
* `frontend/src/features/editor/widgetList.ts`: `toWidgetUpdate` (الترتيب والعرض والارتفاع من قائمة البطاقات) يرسل `project_id` البطاقة، حتى لا يعيدها `PUT` إلى مشروع اللوحة.
* `frontend/src/features/editor/usePreview.ts`: المشروع يُرسل مع كل طلب معاينة بدل أن يُثبَّت عند إنشاء الـhook.
* `frontend/src/features/editor/useCardDraft.ts`: البطاقة الجديدة على مشروع اللوحة، والمعاينة على مشروع البطاقة، و`setProject` يغيّر المشروع ويعيد المعاينة فوراً إن كان هناك استعلام.
* `frontend/src/features/editor/WidgetEditor.tsx`: شجرة الجداول والإكمال من `useSchema(form.project_id)`، فتتبع المختار.
* `frontend/src/features/editor/WidgetEditorPage.tsx`: المحمّل ينتظر قائمة المشاريع (`GET /admin/projects`) أيضاً، وحالات الانتظار الثلاث في مكوّن واحد `Waiting`.
* `frontend/src/features/editor/SettingsColumn.tsx`: مجموعة "المشروع" أول العمود: `<select>` أصلي بالمشاريع كلها، والمعطّل يُكتب "الاسم (معطّل)".
* `frontend/src/features/editor/ColumnsGroup.tsx`: صنف القائمة صار مُصدَّراً باسم `SETTINGS_SELECT` (بلا الخط الأحادي)، وقائمة المحور تضيف `font-mono` لنفسها.
* `frontend/src/features/editor/PreviewCard.tsx`: `forbidden: false` في أدوات المعاينة الخاملة.
* `frontend/src/features/dashboards/cardTools.ts`: `forbidden` في حالة البطاقة: بطاقة ممنوعة بلا تحديث ولا CSV (و"تعديل البطاقة" للمدير يبقى، والمدير لا يُمنع أصلاً).
* `frontend/src/features/dashboards/CardMenu.tsx`: بلا أدوات لا يُرسم زر "⋯".
* `frontend/src/features/dashboards/CardStates.tsx`: خطأ `403` في البطاقة يعرض `widget.forbidden`، وبلا زر إعادة (كان `canRetry` يمنعه أصلاً لـ403).
* `frontend/src/features/dashboards/WidgetHeader.tsx`: وسم صغير باسم المشروع قبل أدوات البطاقة (`ProjectTag`، بنص مخفي "من مشروع" لقارئ الشاشة)، وأدوات فارغة لا تُرسم.
* `frontend/src/features/dashboards/WidgetCard.tsx`: يمرّر `projectName` إلى الترويسة.
* `frontend/src/features/dashboards/DashboardScreen.tsx`: `projectName` للمدير وحده (`useMe`، كما في `web-clean`)، ومن الشجرة.
* `frontend/src/features/dashboards/widgetProject.ts`: جديد. `otherProjectName` (اسم مشروع البطاقة إن اختلف عن مشروع اللوحة، وإلا `null`) و`useProjectNames` من شجرة المساحة.
* `frontend/src/i18n/ar.json`: `editor.project` "المشروع"، و`widget.forbidden`، و`widget.from_project` "من مشروع". "معطّل" من المفتاح الموجود `projects.inactive`.
* اختبارات: `editor/widgetInput.test.ts` و`editor/widgetList.test.ts` و`editor/WidgetEditorPage.test.tsx` و`dashboards/CardStates.test.tsx` و`dashboards/cardTools.test.tsx`، وجديدان `dashboards/widgetProject.test.ts` و`dashboards/WidgetHeader.test.tsx`. و`project_id` في بطاقات `dashboards/grid.test.ts` و`editor/boardRow.test.ts` و`editor/PreviewCard.test.tsx` (الأخير من `web-clean`، أضفت له الحقل بعد الدمج).
* `docs/reports/multi-project-web/*.png`: سبع صور، أكبرها 95 KB.
* `docs/reports/multi-project-web.md`: هذا التقرير.

لا تغيير في `crates/` ولا `styles/tokens.css` ولا `DESIGN.md`، ولا حزمة جديدة.

## الاختبار الفاشل أولاً
**الشريحة 1** (قبل الكود، على الكود القديم): 3 ملفات فشلت، 4 اختبارات و`widgetInput.test.ts` كاملاً:
```
FAIL  src/features/editor/widgetInput.test.ts   TypeError: emptyWidget is not a function
FAIL  WidgetEditorPage.test.tsx > a saved card opens on its own project, and an inactive project is marked in the list   (expected null not to be null)
FAIL  WidgetEditorPage.test.tsx > a new card starts on the dashboard's project   (expected null not to be null)
FAIL  widgetList.test.ts > moveWidget > sends the rest of the widget unchanged   (البطاقة بلا project_id)
FAIL  widgetList.test.ts > toWidgetUpdate > keeps a card from another project on its project, so resizing does not move it to the dashboard's   (expected undefined to be 2)
Test Files  3 failed | 43 passed (46)    Tests  4 failed | 300 passed (304)
```
اختبارات `toWidgetBody` (الحفظ من المحرر يرسل مشروع البطاقة، ومشروعاً اختاره المدير) كانت في `widgetInput.test.ts`، فسقطت مع الملف كله عند الاستيراد قبل أن تصل إلى المقارنة.

**الشريحة 2**: 4 ملفات فشلت:
```
FAIL  widgetProject.test.ts   Cannot find module './widgetProject'
FAIL  CardStates.test.tsx > a card whose project the viewer may not read says so in the card, with no retry
FAIL  WidgetHeader.test.tsx > the header names the card's project when the board passes one
FAIL  cardTools.test.tsx > a card the viewer may not read offers neither refresh nor CSV, since both would be refused
Test Files  4 failed | 44 passed (48)    Tests  3 failed | 318 passed (321)
```

## الفحوص
| الفحص | النتيجة |
| --- | --- |
| `just check` قبل وصول المسارين (بعد `cargo clean -p ...`) | exit 0. |
| `just check` بعد آخر دمج لـ`main` | أول تشغيل **فشل** في `bi-engine --test metabase_risk` (4 اختبارات): الملفات المبنية في `../target` تحمل مسار worktree `web-clean` (`.../mijhar-wt/web-clean/crates/bi-engine/tests/fixtures/...`)، وهي الحالة المذكورة في AGENTS.md و-10. بعد `cargo clean -p bi-engine -p bi-store -p bi-server -p metabase-import` من جديد: exit 0. `check-rules --self-test` و`check-rules` OK، و`fmt` و`clippy`، و`cargo test` 24 مجموعة فيها 484 اختباراً بلا فشل، والواجهة 331 اختباراً في 48 ملفاً، والبناء نجح. |
| `npm run typecheck` و`npm run lint` | ضمن `just check`، نجحا. |
| كاشف Impeccable (`detect --json frontend/src`) | `[]`. |
| `just test-db` و`just mem` | لم يُشغَّلا: المسار لا يعدّل Rust ولا مسار الاستعلام. |

## التحقق في المتصفح

### البيئة
* قاعدتان من `scripts/test-db.compose.yml` باسم compose `mijhar-mpw-db`: MySQL 8.4 على 33331 (قاعدة `shop`، جدول `orders`) وMariaDB 11.4 على 33332 (قاعدة `stats`، جدول `visits`)، ومستخدم `reader` بصلاحية `SELECT` في كل منهما. المنافذ كانت حرة.
* الخادم `mijhar` بميزة `dev-login` (مبني في `../target`) على `127.0.0.1:8111` و`PUBLIC_URL=http://mpw.localhost:5196`، وقاعدة SQLite مؤقتة خارج المستودع، والروابط في متغيرات البيئة `MPW_SHOP_URL` و`MPW_STATS_URL` على سطر الأمر. لم أقرأ أي ملف `.env`.
* الواجهة `DEV_API_PROXY=http://127.0.0.1:8111 npx vite --host 127.0.0.1 --port 5196`.
* عبر الـAPI: مشاريع "المتجر" (1) و"التحليلات" (2) و"الأرشيف" (3، معطّل)، ومجلد "المبيعات" في المتجر، ولوحة "لوحة المبيعات والزيارات" فيها "المبيعات حسب المدينة" (أعمدة، مشروع اللوحة) و"الزيارات اليومية" (خطي، `project_id: 2`). مشاهد `viewer@mpw.test` له صف في `project_permissions` للمتجر بلا `all_folders`، وصف للمجلد وحده.
* الصور من Chrome بلا واجهة (Playwright، `chrome-headless-shell`) بحجم النافذة لا الصفحة، بعد `document.fonts.ready` و`document.fonts.check('600 16px Alyamama')`، بمعامل بكسل 1. الدخول بـ`/api/v1/auth/dev-login`.

### ما رأيته
* **الـAPI أولاً (curl):** `GET /dashboards/1` يرد البطاقتين بـ`project_id` 1 و2. المدير يشغّل الاثنتين. المشاهد: البطاقة 1 ترد 200، والبطاقة 2 ترد 403 `forbidden`.
* **المحرر للمدير** (`/admin/widgets/2?dashboard=1`، `editor-1440.png` و`editor-390.png`): مجموعة "المشروع" أول عمود الإعدادات، والقائمة بالترتيب "الأرشيف (معطّل)"، "التحليلات" (مختار)، "المتجر". المعاينة شغّلت `SELECT day, visits FROM visits` على المشروع 2 (5 صفوف، والرسم الخطي في البطاقة). في 390 المجموعة نفسها في عمود الإعدادات تحت المعاينة.
* **تغيير المشروع إلى المعطّل** (`editor-inactive-1440.png`): أرسل المتصفح `GET /projects/3/schema` و`POST /projects/3/preview-sql`، وكلاهما 409. تحت الاستعلام جملة الخطأ الموجودة "هذا المشروع معطّل، فعّله من إعدادات المشروع ثم أعد المحاولة"، و"تشغيل" صار الزر الأساسي، والملاحظة "آخر تشغيل فشل...". ثم إلى "المتجر": `GET /projects/1/schema` و`POST /projects/1/preview-sql`، والخطأ "رفضت قاعدة البيانات الاستعلام..." لأن `visits` ليس في `shop`. هذا يثبت أن المعاينة والشجرة تتبعان المختار.
* **اللوحة للمدير** (`dashboard-admin-1440.png` و`dashboard-admin-390.png`): البطاقتان ببياناتهما. في "الزيارات اليومية" وسم "التحليلات" بعد وقت التنفيذ وقبل الأدوات، وليس في "المبيعات حسب المدينة". في 390 الوسم بجانب العنوان وزر "⋯".
* **اللوحة للمشاهد** (`dashboard-viewer-1440.png` و`dashboard-viewer-390.png`): "المبيعات حسب المدينة" ببياناتها. "الزيارات اليومية" تعرض "لا تملك صلاحية هذه البطاقة، فبياناتها من مشروع آخر. اطلب صلاحيته من المسؤول"، بلا زر إعادة ولا أدوات ولا "⋯"، وبلا وسم مشروع.
* لا تمرير أفقي في أي صورة (`scrollWidth` = عرض النافذة). سجل المتصفح ليس فيه إلا رسائل Vite وReact DevTools، والردود 409 و403 المتوقعة أعلاه.

### ما لم أستطع
* القائمة الأصلية `<select>` لا تُرسم مفتوحة في لقطة Chrome بلا واجهة، فالصورة تُظهرها مغلقة على المختار. خياراتها قرأتها من DOM (أعلاه)، وصورة المشروع المعطّل تُظهر "الأرشيف (معطّل)" مختاراً.
* لم أجرّب حفظ البطاقة بعد تغيير مشروعها في المتصفح؛ ما يرسله الحفظ يغطيه `widgetInput.test.ts`.
* لا لمس حقيقي في 390، والوضع الداكن لم يُصوَّر.

## الافتراضات
1. **"مكوّن القائمة الموجود في المحرر":** `<select>` الأصلي بصنف قوائم عمود الإعدادات (`SETTINGS_SELECT`، الصنف نفسه لقائمة المحور الأفقي)، لا مكوّن جديد. `SizeSelect` لم يناسب: صنفه للوحة لا لعمود الإعدادات.
2. **مصدر قائمة المشاريع:** `GET /admin/projects` لا `GET /workspace/tree`، لأن الشجرة بلا `is_active` ولا يُعرف منها المعطّل. المحرر للمدير وحده.
3. **تغيير المشروع يعيد المعاينة فوراً** إن كان هناك استعلام، بدل أن تبقى نتيجة المشروع السابق معروضة.
4. **"التصدير CSV يتبع القاعدة نفسها":** البطاقة الممنوعة بلا تحديث ولا CSV (الخادم يرفضهما بـ403)، واسم المشروع للمدير فقط. فشل تصدير بـ403 لبطاقة شغّلت قبل سحب الصلاحية يعرض الجملة العامة `errors.forbidden` عبر `RequestError` الموجود.
5. **مكان اسم المشروع:** وسم صغير بإطار `seam` ونص `muted` قبل الأدوات مباشرة، بشكل وسم "النتيجة مقطوعة". `DESIGN.md` لا يصفه؛ لم ألمسه.
6. **المدير في اللوحة:** `useMe().data?.role === 'admin'`، الإشارة التي وضعها `web-clean`.

## أسئلة مفتوحة
1. **مبدّل المشروع في الشريط العلوي داخل المحرر** يعرض "الأرشيف" (أول مشروع بالاسم) لا مشروع اللوحة، لأن `pickProject` في `features/workspace/currentProject.ts` لا يقرأ `?dashboard=` من رابط المحرر. السلوك سابق لهذا المسار وخارج ملفاته؛ صار أوضح الآن لأن المحرر فيه قائمة مشروع ثانية. اقتراح: مسار صغير في `features/workspace/`.
2. **وصف الوسم في `DESIGN.md`:** يحتاج سطراً في فقرة Cards (Header) إن قُبل شكله.

## التنظيف
أوقفت الخادم (8111) وVite (5196)، وحذفت حاويات compose `mijhar-mpw-db` وشبكتها (`down -v`). لم ألمس `mijhar-trial-db-mariadb-1` ولا الخادم على 8080. المسار لا يملك `target/` خاصاً به (بنى في المجلد المشترك ولم يحذفه).

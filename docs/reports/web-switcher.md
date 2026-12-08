# تقرير إغلاق: web-switcher

## الحالة
أُصلح الخلل. مبدّل المشروع والشجرة الجانبية يتبعان الآن اللوحة في محرر اللوحة (`/admin/dashboards/:id`)، وفي صفحة البطاقة الجديدة (`/admin/dashboards/:id/widgets/new`)، وفي تعديل البطاقة (`/admin/widgets/:id?dashboard=<id>`). العمل في commitين للكود وcommit للتقرير. `just check` نجح بعد `git merge main`.

## ما تغيّر
* `frontend/src/features/workspace/currentProject.ts`: دالة صافية جديدة `routePlace(pathname, search)` تعيد `RoutePlace` بـ`matchPath`. تقرأ اللوحة من المسارات الثلاثة `/dashboards/:id` و`/admin/dashboards/:id` و`/admin/dashboards/:id/widgets/new`، وتقرأ `?dashboard=` في مسار تعديل البطاقة وحده. المشروع يُقرأ من `/projects/:id/*` كما كان. `routeId` انتقلت من الـhook إلى هنا باسم `positiveId`، فصار تحويل الرقم في مكان واحد. `pickProject` لم تتغير.
* `frontend/src/features/workspace/currentProject.test.ts`: خمسة اختبارات جديدة تغطي كل حالات ملف المسار (التفاصيل أدناه).
* `frontend/src/features/workspace/useCurrentProject.ts`: يأخذ `pathname` و`search` من `useLocation` ويمررهما إلى `routePlace`، بدل استدعاء `useMatch` مرتين.
* `docs/reports/web-switcher.md`: هذا التقرير.

## الـcommits
1. `1a7f31e` `refactor(web/workspace): read the route place in a pure function`: نقل السلوك القديم كما هو إلى `routePlace(pathname)` (المساران القديمان فقط)، بلا أي تغيير في السلوك.
2. `17c1bf8` `fix(web/workspace): follow the edited dashboard in the project switcher`: الإصلاح مع الاختبارات.
3. commit هذا التقرير.

## الاختبار الفاشل أولاً
شغّلت الاختبارات الجديدة مرتين قبل الإصلاح، بالأمر `npx vitest run src/features/workspace/currentProject.test.ts`:

**على الكود الأصلي (`bf068ca`)**: الدالة غير موجودة، ففشلت الاختبارات الخمسة الجديدة:
```
 FAIL  src/features/workspace/currentProject.test.ts > the dashboard page, its editor and both card editors name the dashboard
TypeError: routePlace is not a function
 ...
 Test Files  1 failed (1)
      Tests  5 failed | 3 passed (8)
```

هذا الفشل لا يُظهر الخلل نفسه، فأضفت خطوة: نقلت السلوك القديم إلى دالة صافية بلا تغيير (commit `1a7f31e`)، ثم شغّلت الاختبارات عليه. **على السلوك القديم بعد نقله**:
```
 ❯ src/features/workspace/currentProject.test.ts (8 tests | 2 failed) 6ms
   × the dashboard page, its editor and both card editors name the dashboard 3ms
   × the card editor shows its dashboard's project over the last pick 0ms

 FAIL  ... > the dashboard page, its editor and both card editors name the dashboard
AssertionError: expected { dashboardId: null, projectId: null } to deeply equal { dashboardId: 21, projectId: null }
 ❯ src/features/workspace/currentProject.test.ts:28:50
     28|   expect(routePlace('/admin/dashboards/21', '')).toEqual({ dashboardId…

 FAIL  ... > the card editor shows its dashboard's project over the last pick
AssertionError: expected 1 to be 2 // Object.is equality
 ❯ src/features/workspace/currentProject.test.ts:49:89

 Test Files  1 failed (1)
      Tests  2 failed | 6 passed (8)
```
السطر 28 هو `/admin/dashboards/21`: المسار القديم لا يرى اللوحة فيه. والفشل الثاني هو خلل المالك بعينه: في تعديل بطاقة من لوحة المشروع 2، يختار المبدّل المشروع 1 لأنه آخر اختيار للمستخدم. حالات الرفض (`abc` و`0` و`-1` و`1.5`، و`/admin/users?dashboard=21`) والمشروع من `/projects/3/tables/orders` نجحت قبل الإصلاح، وبقيت لتحرس السلوك.

**بعد الإصلاح**: `Test Files 3 passed (3)`، و`Tests 13 passed (13)` في مجلد `workspace`.

### الاختبارات الجديدة
* `/dashboards/21` و`/admin/dashboards/21` و`/admin/dashboards/21/widgets/new` و`/admin/widgets/5?dashboard=21` تعيد كلها اللوحة 21.
* `/admin/widgets/5` بلا `dashboard`، وبالقيم `abc` و`0` و`-1` و`1.5`: بلا لوحة.
* `/admin/users?dashboard=21`: بلا لوحة ولا مشروع.
* `/projects/3/tables/orders`: المشروع 3.
* `pickProject` مع `routePlace('/admin/widgets/5', '?dashboard=21')` وآخر اختيار المشروع 1: يختار المشروع 2.

## الفحوص
قبل أول `just check` نفّذت `cargo clean -p bi-engine -p bi-store -p bi-server -p metabase-import` في المجلد المشترك `../target` (حُذف 384 ملفاً، 412.5 MiB)، والبناء كله فيه بـ`CARGO_TARGET_DIR="$PWD/../target"`.

`git merge main` أعاد `Already up to date`: `main` على `bf068ca` ولم يتقدم. ثم `just check` كاملاً بعده، وانتهى بـexit 0:

| الفحص | النتيجة |
| --- | --- |
| `check-rules --self-test` و`check-rules` | OK و OK. |
| `cargo fmt --all -- --check` | نجح بلا فرق. |
| `cargo clippy --workspace --all-targets -- -D warnings` | نجح بلا تحذير، وبنى الحزم الأربع من هذا الـworktree. |
| `cargo test --workspace` | 24 مجموعة كلها ok: 484 اختباراً نجحت، 0 فشل، 0 متجاهَل. |
| `npm run typecheck` | بلا خطأ. |
| `npm run lint` | بلا خطأ ولا تحذير. |
| `npm run test` (vitest) | 336 اختباراً في 48 ملفاً، كلها نجحت. |
| `npm run build` | نجح. |
| `just mem` و`just test-db` | لم يُشغَّلا: المسار لا يمس `crates/` ولا مسار الاستعلام. |
| التحقق البصري | لم يُجرَ، كما يطلب ملف المسار: لا خادم، ولا المنفذ 8080، ولا `target/` في مجلد `main`. |

## الافتراضات والأسئلة المفتوحة
1. **خطوة النقل قبل الإصلاح:** ملف المسار يطلب تشغيل الاختبار على الكود القديم. على الكود الأصلي يفشل لأن الدالة غير موجودة فقط، فنقلت السلوك القديم أولاً بلا تغيير، حتى يُظهر الفشل الخلل نفسه. الفشلان مسجّلان أعلاه.
2. **تحويل الرقم مطابق لصفحة تعديل البطاقة:** `positiveId` تفعل ما تفعله `WidgetEditorPage.tsx` مع `?dashboard=` (`Number` ثم عدد صحيح آمن أكبر من 0)، وما كانت تفعله `routeId` القديمة. لذلك تُقبل صيغ مثل `0x15`، أو رقم حوله مسافات، في الموضعين معاً. أبقيتها كذلك حتى لا يختلف المبدّل عن اللوحة التي تحمّلها الصفحة.
3. **بطاقة مشروعها غير مشروع لوحتها:** لا كود خاص بها. `routePlace` لا تقرأ إلا رقم اللوحة، فالمبدّل يتبع مشروع اللوحة دائماً، ومشروع البطاقة يبقى في قائمة "المشروع" داخل المحرر. كتبت السبب في تعليق فوق `CARD_EDITOR`.
4. **لوحة لا يراها المستخدم:** `findDashboard` لا تجدها، فتنتقل `pickProject` إلى آخر اختيار ثم الأول كما كانت. الاختبار الموجود (`dashboardId: 99`) يغطي ذلك، ولم أضف غيره.
5. **`useLocation` بدل `useMatch`:** `useMatch` كانت تفك ترميز المسار قبل المطابقة، و`routePlace` تطابق `pathname` كما هو، كما تفعل `pageLayout`. لا أثر لذلك على أرقام اللوحات والمشاريع.
6. **سؤال مفتوح:** صفحة المشروع في الإدارة (`/admin/projects/:id`) لا تغيّر المبدّل، لا قبل الإصلاح ولا بعده. ملف المسار لا يذكرها فلم ألمسها. إن أراد المالك أن يتبعها المبدّل فهذا مسار صغير آخر.
7. **التنظيف:** المسار بنى في `../target` المشترك، فليس له `target/` خاص. لم أشغّل خادماً ولا حاوية Docker. `frontend/node_modules` من `npm ci` باقٍ في الـworktree (غير متتبَّع)، ويذهب حين يحذف المدير الـworktree.

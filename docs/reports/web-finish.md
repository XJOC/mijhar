# تقرير الإغلاق: مسار web-finish

خمس شرائح من ست نُفّذت أو تُحقّق منها. الشريحة 3 (التمرير) توقفت عند شرط ملف المسار، والبديل مكتوب أدناه.

## ما تغيّر، ملفاً ملفاً
* `frontend/src/features/editor/completion.ts`: دالة `schemaNamespace` تحوّل رد `/schema` إلى شكل `SQLNamespace` في `lang-sql`: جدول ← أعمدته، ونوع العمود تلميح بجانب اسمه.
* `frontend/src/features/editor/completion.test.ts`: اختباران للتحويل (جدولان أحدهما باسم عربي، وقاعدة بلا جداول).
* `frontend/src/features/editor/sqlEditorSetup.ts`: الإكمال صار `autocompletion({ override })` بثلاثة مصادر: أسماء الفلاتر، وكلمات MySQL، والجداول والأعمدة عبر `schemaCompletionSource`. داخل `{{` يرد المصدران الأخيران `null`، فلا يظهر إلا أسماء الفلاتر. مصدر الجداول يُبنى مرة لكل كائن schema جديد.
* `frontend/src/features/editor/SqlEditor.tsx`: خاصية `schema` تُقرأ عند كل إكمال من `ref`، فلا يُعاد بناء المحرر حين يصل الرد.
* `frontend/src/features/editor/WidgetEditor.tsx`: يستعمل `useSchema(projectId)` من `features/explorer/schema.ts` بمفتاحه نفسه، ولا يعرض خطأه.
* `frontend/src/features/admin/users/UnlinkAction.tsx`: خاصية `isLinked`. غير المربوط لا يرى الزر. بعد فك الربط يبقى سطر "فُكّ الربط…" وحده، لأن القائمة المحدّثة تجعل المستخدم غير مربوط.
* `frontend/src/features/admin/users/UserRow.tsx`: يمرّر `user.is_linked`.
* `frontend/src/features/explorer/EmptyPage.tsx` (جديد): ترويسة جدول بأزرار الفرز و`aria-sort` وعلامة ▲/▼، وتحتها رسالة الفراغ.
* `frontend/src/features/explorer/TableView.tsx`: صفحة بلا صفوف تعرض `EmptyPage` بأعمدة `/schema` بدل حالة الفراغ العامة، ودالة `sortBy` مشتركة بين الحالتين.
* `frontend/src/features/explorer/TableHeader.tsx`: عبارة "نحو N صف" صارت من `plural`.
* `frontend/src/i18n/index.ts`: `plural(base, count, shown)` فوق `Intl.PluralRules('ar')`، ونوع `PluralBase` يقبل فقط بادئة صيغها الست كلها موجودة في `ar.json` (خطأ ترجمة عند نقص صيغة).
* `frontend/src/i18n/index.test.ts` (جديد): الأعداد 0 و1 و2 و3 و11 و100، والعدد بفواصله كما يمرّره المستدعي.
* `frontend/src/i18n/ar.json`: ست مفاتيح `explorer.rows_about.{zero,one,two,few,many,other}`، وحُذف `explorer.approx_before` و`explorer.approx_after` لأنهما لم يعودا مستعملين.
* `docs/reports/web-finish.md`: هذا التقرير.

## الشرائح
1. **الإكمال من الجداول والأعمدة:** تم.
2. **فك الربط للمربوط فقط:** تم.
3. **التمرير عند التنقل:** لم يُنفَّذ. `ScrollRestoration` في `react-router` 8.5.3 يستدعي `useDataRouterContext`، أي يتطلب router بيانات (`createBrowserRouter` و`RouterProvider`)، و`App.tsx` يستعمل `BrowserRouter`. هذا تغيير نوع الـrouter، فتوقفت حسب ملف المسار. البديلان:
   * **(أ) الموصى به:** `createBrowserRouter(createRoutesFromElements(...))` بشجرة `<Route>` الحالية نفسها دون تغيير، مع عنصر جذر يعرض `<Outlet />` و`<ScrollRestoration />`، و`<RouterProvider>` مكان `<BrowserRouter>`. نحو 15 سطراً في `App.tsx`. يعطي البداية من الأعلى والرجوع إلى الموضع السابق (يحفظه في `sessionStorage`).
   * **(ب) بلا تغيير الـrouter:** مكوّن صغير داخل `BrowserRouter` يقرأ `useNavigationType()` و`useLocation()`: عند `PUSH` أو `REPLACE` مع تغيّر `pathname` يستدعي `window.scrollTo(0, 0)`، وعند `POP` يترك الاستعادة للمتصفح (`history.scrollRestoration = 'auto'`). أبسط، لكن الاستعادة قد تفشل إن لم يكن المحتوى قد رُسم بعد (صفحة تنتظر الشبكة).
4. **صفحة مستعرض فارغة تُبقي الترويسة:** تم.
5. **الجمع العربي:** تم.
6. **آخر تسمية على المحور الأفقي:** العيب زال، ولم أغيّر `chartConfig.ts`. التفاصيل في التحقق البصري.

## بوابة الجودة (البند د)
`just check` كاملاً بعد آخر `git merge main` (حتى `099b4d2`)، خرج بالرمز 0. أول محاولة `--ff-only` رُفضت لأن `main` تقدّم، فدمجت وأعدت الفحص:
* `cargo fmt --all -- --check`: نجح.
* `cargo clippy --workspace --all-targets -- -D warnings`: نجح بلا تحذير.
* `cargo test --workspace`: 369 نجح، 0 فشل.
* `check-rules` و`check-rules --self-test`: OK.
* `npm run typecheck`: نجح.
* `npm run lint`: نجح (`--max-warnings 0`).
* `npm test` (vitest): 176 اختباراً، كلها نجحت.
* `npm run build`: نجح.
* `just mem` لم يُشغَّل: المسار لا يمس مسار الاستعلام في الخادم.

البناء في المجلد المشترك `../mijhar-wt/target` بضبط `CARGO_TARGET_DIR` عليه صراحة في الأمر نفسه، لأن الـworktree بلا `.cargo/config.toml`، وبدونه كان cargo سينشئ `target/` جديداً داخل المسار.

## حجم الواجهة (gzip)
| | قبل المسار (`7bc9de5`) | بعده (بعد دمج `main`) |
| --- | --- | --- |
| JS الأساسية (`index`) | 112.39 kB | 112.58 kB |
| حزمة المحرر (`WidgetEditorPage`) | 125.37 kB | 125.58 kB |
| Chart.js (`ResultChart`) | 71.87 kB | 71.88 kB |
| CSS | 4.08 kB | 4.08 kB |

القياس "بعد" يشمل ما دمجه `decimal-text` في `main` (`format.ts` و`DataTable.tsx`)، فلا تُنسب الزيادة كلها لهذا المسار. `schemaCompletionSource` و`keywordCompletionSource` من `lang-sql` كانا داخل حزمة المحرر أصلاً.

## التحقق البصري (Chrome، MySQL 8.4 حقيقية)
البيئة: compose باسم `mijhar-wf-db` (خدمة `mysql` وحدها) على المنفذ 33111، بالبذرة نفسها التي في `scripts/test-db.sh` مع جدول `sales` (عشرة صفوف، خمسة أيام). الخادم بناء `--features dev-login` على `127.0.0.1:8087` و`PUBLIC_URL=http://web-finish.localhost:5180`، والواجهة Vite على 5180. المشروع واللوحة وبطاقة خطية ومستخدم مشاهد أُنشئت عبر الـAPI، وجعلت المشاهد مربوطاً بتعديل `oidc_sub` في SQLite التجربة (dev-login لا يربط).

1. **الإكمال:** كتابة `SELECT * FROM sa` أظهرت `sales` أول القائمة ثم كلمات SQL. وبعد `sales.` ظهرت الأعمدة الأربعة بأنواعها (`city varchar`، `day date`، `id int`، `total decimal`). وبعد `{{` ظهر `city` وحده بلا كلمات SQL.
   * **فشل الفهرس:** غيّرت `env_url_key` المشروع إلى متغير غير مضبوط، فرد `/schema` بـ503. المحرر فُتح وعمل، و`sa` أظهر كلمات SQL وحدها، ولا رسالة خطأ. لم أجرّب `catalog_too_large` نفسه (يحتاج أكثر من 1000 جدول)، لكن المسار في الكود واحد: أي خطأ يترك `schema` غير معرّف.
2. **فك الربط:** صف المدير (غير مربوط) بلا زر "فك ربط الدخول"، وصف المشاهد المربوط فيه الزر. التأكيد ثم "نعم، فك الربط": اختفى الزر وبقي "فُكّ الربط، ويُربط الحساب من جديد بأول دخول".
3. **التمرير:** لم يُغيَّر شيء (انظر الشريحة 3).
4. **صفحة فارغة:** `orders` مع `sort_by=note&sort_dir=desc&search_col=note&search=zzz`: الترويسة بأعمدتها الثلاثة و`note ▼`، وتحتها "لا توجد صفوف في هذه الصفحة". الضغط على `note` ألغى الفرز (`aria-sort` صار `none` في كل الأعمدة)، كما في الجدول المملوء.
5. **الجمع:** `types` "نحو صفين"، و`customers` "نحو 10 صفوف"، و`orders` "نحو 100 صف"، و`numbers` "نحو 1,000 صف". لم أرَ صيغ 0 و1 و11 في المتصفح لعدم وجود جدول بهذه التقديرات؛ يغطيها اختبار vitest.
6. **المحور الأفقي:** البطاقة الخطية في صفحة اللوحة (عرض 2 على نافذة 1400px) وفي معاينة المحرر: `2026-11-01` و`2026-11-05` ظاهرتان كاملتين في الطرفين. لم أجرّب نافذة ضيقة.
* لا أخطاء في console المتصفح.

## افتراضات وأسئلة مفتوحة
1. **`EmptyPage` تكرر نحو 20 سطراً من ترويسة `DataTable`** (`ariaSort` وزر الفرز)، لأن `DataTable.tsx` خارج حدودي. الأنظف أن يعرض `DataTable` ترويسته مع رسالة الفراغ حين تكون الصفوف صفراً، فيُحذف `EmptyPage`. يحتاج مساراً يُسمح له بتعديل `DataTable.tsx`.
2. **عبارات الصفوف خارج المستعرض بلا جمع:** "تم تصدير أول N صف فقط" (`export.truncated_after` في `ExportNotice` داخل `features/dashboards`) و"عدد الصفوف: N" في `DataTable`. كلاهما خارج حدودي، و`plural` جاهز لهما.
3. **رابط الاتصال يجب أن يحوي اسم القاعدة:** بلا `/mijhar_test` في `WF_DB_URL` ردّت MySQL بالخطأ 1046 (لا قاعدة مختارة) رغم أن `db_name` في المشروع. هل `db_name` للفهرس فقط عن قصد؟ إن كان كذلك فيستحق سطراً في وثائق النشر.
4. **سطر "فُكّ الربط" يبقى** ما دام الصف معروضاً، حتى لو رُبط المستخدم من جديد قبل إعادة تحميل الصفحة. حالة نادرة، تركتها.
5. اختبار `i18n/index.test.ts` ملف جديد بجانب `index.ts`؛ ملف المسار يطلب الاختبار ولا يذكر اسم ملفه.

## التنظيف
حُذفت حاوية MySQL (`mijhar-wf-db`) وشبكتها، وأُوقف الخادم وVite. لم أنشئ `target/` داخل المسار. ملفات التجربة (SQLite ونسخة الخادم والبذرة) في مجلد scratchpad خارج المستودع.

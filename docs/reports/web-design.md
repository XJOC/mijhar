# تقرير إغلاق: web-design

## الخلاصة
* الواجهة كلها على `DESIGN.md`: الوضع الداكن افتراضياً والفاتح بقيمه الخاصة، وخطّا اليمامة وJetBrains Mono محليان، واللوحة بخطوط 1px، واللوحة الجانبية للاستعلام، وبقية الشاشات بالمكوّنات نفسها.
* الشريحة 6 بعد دمج `store-layout`: شكل اللوحة (متلاصقة أو منفصلة) وارتفاع البطاقة (1 إلى 3 صفوف) من المحرر حتى العرض.
* سبعة commits للشرائح: `e20e0cd` (1) و`914fa83` (2) و`7a3cbcf` (3) و`36c6eee` (4) و`ba34d8c` (5) و`9c057b6` و`bb142e7` (6)، وبينها `git merge main` بلا تعارض.
* لا حزمة npm جديدة، ولم يُلمس `crates/` ولا `tools/`. كل الملفات داخل حدود المسار.
* كاشف Impeccable بلا نتائج (`[]`).

## ما تغيّر
المسارات من `frontend/src/`.

### الأساس (الشريحة 1)
* `styles/tokens.css`: أُعيد من `DESIGN.md`: ألوان الأدوار بأسمائها (داكن افتراضي و`[data-theme="light"]`)، وألوان مشتقة من التمييز بـ`color-mix`، والخطوط، وأحجام النص بمعامل `--fs: 1.1` (لا يُطبَّق على الأرقام)، والزوايا، ونقطتا التحول `phone` (760) و`sheet` (1240)، وحركة `swap`، و`--board-row`، و`@font-face` للملفات المحلية، والقواعد الأساسية (التحديد، والتركيز، والروابط، وشريط التمرير، و`prefers-reduced-motion`). مسح المقاييس الافتراضية يجعل أي صنف خارج الـtokens لا يعمل.
* `assets/fonts/*.woff2` (جديد، 5 ملفات): اليمامة (عربي، لاتيني، لاتيني موسّع) وJetBrains Mono (لاتيني، لاتيني موسّع). الخطّان متغيّرا الوزن، فملف واحد لكل نطاق يغطي الأوزان كلها.
* `assets/fonts/Alyamama-OFL.txt` و`JetBrainsMono-OFL.txt` (جديد): الرخصتان من مستودع Google Fonts.
* `App.tsx`: `initTheme()` قبل أول رسم فقط.
* `components/theme.ts` (جديد): الوضع من `localStorage` ثم `prefers-color-scheme` ثم داكن، ويتبع النظام ما لم يختر المستخدم، و`useTheme` للمكوّنات.
* `components/ThemeToggle.tsx` (جديد): زر الوضع في الشريط العلوي.
* `components/icons.tsx` (جديد): أيقونات SVG خطية 16px بسمك 1.75، بدل الرموز النصية (☰ ↑ ↓ × ▲ ▼).
* `features/dashboards/charts/palette.ts` (+ اختبار، جديد): السلسلة الأولى بلون التمييز، والثانية بلون `prev`، وما بعدهما درجات من التمييز.
* `features/dashboards/charts/theme.ts`: يقرأ ألوان الرسم وخطوطه من الـtokens، مرة لكل وضع.
* `features/editor/sqlEditorSetup.ts`: ألوان الصياغة من `syntax-*`، وكتلة SQL كما في `DESIGN.md`، وبلا ligatures.
* نحو 40 ملفاً تغيّرت فيها أسماء الأصناف فقط (`text-text-muted` إلى `text-muted`، و`bg-surface-raised` إلى `bg-panel`، و`text-sm` إلى `text-control`...) آلياً في commit الشريحة 1، ومنها ملفات الإدارة والمستعرض والمحرر التي لم تتغير بعدها.

### الهيكل (الشريحة 2)
* `components/AppLayout.tsx`: شبكة الشريط العلوي 48px والشجرة 240px (228 تحت 1240) والصفحة، وكل منطقة تمرّر وحدها. تحت 760 صفحة واحدة، والشجرة درج بستارة. صفحة اللوحة بلا حواف لأنها ترسم أعمدتها.
* `features/workspace/TopBar.tsx` (جديد): زر القائمة (جوال)، والعلامة، ومبدّل المشروع، وزر الوضع، والحساب.
* `features/workspace/BrandMark.tsx` (جديد): العدسة بحدقة بلون التمييز، والاسم.
* `features/workspace/ProjectSwitcher.tsx` (جديد): المشروع الحالي بحرفه الأول، وقائمة للانتقال إن كان أكثر من مشروع.
* `features/workspace/AccountMenu.tsx` (جديد): الصورة الرمزية، والاسم والبريد، والخروج.
* `features/workspace/Sidebar.tsx`: الأقسام ثم المجلدات ثم "بواسطة مجهر"، وحالات التحميل والخطأ والفراغ.
* `features/workspace/SectionNav.tsx` (جديد): مستعرض الجداول، وشاشات الإدارة للمدير.
* `features/workspace/FolderTree.tsx` (جديد): مجلدات تُطوى، بعدد لوحاتها، ومجلد اللوحة الحالية مفتوح.
* `features/workspace/navStyles.ts` (جديد): أصناف عناصر الشجرة في مكان واحد.
* `features/workspace/currentProject.ts` (+ اختبار، جديد): المشروع المعروض من المسار ثم آخر اختيار ثم الأول.
* `features/workspace/useCurrentProject.ts` و`useDashboardCrumbs.ts` (جديد): الشجرة والمشروع الحالي، ومسار اللوحة.
* `features/workspace/initial.ts` (+ اختبار، جديد): الحرف الأول بعد "ال".
* `components/Breadcrumbs.tsx` و`components/Popover.tsx` (جديد): مسار التنقل، ولوحة منسدلة تُغلق بـEscape وبالنقر خارجها.
* `features/auth/LogoutButton.tsx`: عنصر داخل قائمة الحساب.
* حُذف `features/admin/AdminNav.tsx` و`features/workspace/ProjectTree.tsx` (حلّت محلهما الشجرة الجديدة).

### اللوحة والبطاقات (الشريحة 3)
* `features/dashboards/DashboardScreen.tsx`: عمودا اللوحة واللوحة الجانبية، والفلاتر، والتذييل.
* `features/dashboards/DashboardHeader.tsx` (جديد): المسار، والعنوان والوصف، ونسخ الرابط، والتعديل (للمدير)، وتحديث كل البطاقات.
* `features/dashboards/FilterBar.tsx` و`FilterField.tsx`: شرائح 36px (الاسم الخافت ثم القيمة)، وزر "تطبيق" يصير أساسياً حين تتغير القيم.
* `features/dashboards/WidgetCard.tsx`: خلية اللوحة بحالاتها الأربع، والتحديد بالنقر للمدير.
* `features/dashboards/WidgetHeader.tsx`: العنوان، ووقت آخر تنفيذ، وأدوات 26px (`<>` للمدير، والتحديث، وCSV)، وتظهر عند المرور في بطاقتي المؤشر والأعمدة.
* `features/dashboards/CardStates.tsx` (جديد): هيكل تحميل بشكل البطاقة، وفراغ يقترح مسح الفلاتر أو عرض الاستعلام، وخطأ بالسبب ورمزه وزر إعادة.
* `features/dashboards/WidgetBody.tsx` و`ErrorBoundary.tsx` و`PagePadding.tsx` (جديد): الجسم حسب النوع، وحواف حالتي التحميل والفشل.
* `features/dashboards/charts/KpiCard.tsx`: الرقم بخط الأرقام 26px، ومثلث ونسبة بعلامة ناقص حقيقية، و"مقابل" القيمة السابقة.
* `features/dashboards/charts/kpi.ts` (+ اختبار): يعيد القيمة السابقة أيضاً.
* `features/dashboards/charts/BarList.tsx` (جديد): سلسلة أعمدة واحدة قائمة أفقية كما في المرجع، والمجموع أسفلها.
* `features/dashboards/charts/ChartLegend.tsx` (جديد): مفتاح الرسم فوقه بنص الصفحة.
* `features/dashboards/charts/ResultChart.tsx` و`chartConfig.ts` (+ اختبار): الرسم من اليسار لليمين، والمحور الرأسي يساراً بوحدات عربية، وخط 2px للسلسلة الأولى و1.5 للبقية بلا نقاط، وخط عمودي تحت المؤشر، وتلميح بألوان اللوحة.
* `features/dashboards/charts/format.ts` (+ اختبار): `formatAxisValue` ("45 ألف")، وعلامة الناقص الحقيقية.
* `features/dashboards/charts/ChartProblemView.tsx`: رسالة الإعداد بلون النص لا بلون الخطأ.
* `features/dashboards/grid.ts` (+ اختبار): الامتداد على 4 أعمدة و2 في الجوال.
* `components/DataTable.tsx`: رأس خافت 13px، وصفوف 44px بخطوط `grid`، والأرقام بخط الأرقام في النهاية، ونوع `card` بلا إطار يملأ البطاقة، ونوع `framed` للصفحات.
* `components/Button.tsx`: الأنواع الثلاثة كما في `DESIGN.md` و`IconButton` و`buttonClass` للروابط.
* `components/Skeleton.tsx` و`EmptyState.tsx` و`ErrorState.tsx`: الألوان الجديدة، ورمز الخطأ بجانب السبب.

### لوحة الاستعلام (الشريحة 4)
* `features/dashboards/inspector/Inspector.tsx` (جديد): عمود 360px، وتحت 1240px لوحة من الأسفل بستارة ومقبض، وEscape يغلقها والتركيز ينتقل إليها.
* `features/dashboards/inspector/InspectorBody.tsx` (جديد): العنوان والنوع والعرض، وSQL، والمصدر والصفوف وآخر تشغيل، و"فتح في المحرر" و"تشغيل"، والحذف معزول أسفلها بـ`ConfirmAction`. الحركة 200ms.
* `features/dashboards/inspector/SqlBlock.tsx` و`sqlHighlight.ts` (+ اختبار، جديد): تلوين SQL صغير بلا CodeMirror، حتى لا تحمّل صفحة اللوحة حزمة المحرر.
* `features/dashboards/inspector/ResultPreview.tsx` (جديد): أول 5 صفوف.
* `components/ConfirmAction.tsx`: الألوان الجديدة فقط.

### بقية الشاشات (الشريحة 5)
* `components/form.tsx`: الحقل 36px بزاوية 6px وإطار `seam`، والتسمية 13px.
* `components/tableStyles.ts` (جديد): خلايا الجداول البسيطة خارج `DataTable`.
* `features/auth/LoginPage.tsx`: لوحة واحدة بالعلامة وزر أساسي، و"بواسطة مجهر" تحتها.
* `features/auth/AuthGuard.tsx`: حواف حالة التحميل.
* `features/admin/AdminPage.tsx`: أقسام بزاوية 6px وعناوين 16px.
* `features/admin/users/UsersPage.tsx` و`UserRow.tsx`: جدول بالشكل الجديد، والحالة نقطة وكلمة.
* `features/admin/projects/FolderRow.tsx` و`features/editor/WidgetRow.tsx`: أيقونات الأسهم.
* `features/explorer/TablesPage.tsx` و`FilterBadge.tsx` و`ApproxRows.tsx` و`TableHeader.tsx` و`TableView.tsx` و`ExplorerQueryView.tsx`: الجدول والشارة والأرقام بالشكل الجديد، والروابط بلا خط إلا عند المرور.
* `features/admin/dashboards/*` و`features/editor/DashboardEditorPage.tsx` و`WidgetEditor.tsx` و`WidgetsSection.tsx`: الروابط والأزرار بالشكل الجديد.

### الشكل والارتفاع (الشريحة 6)
* `api/types.ts`: `Layout` و`layout` في `Dashboard` و`NewDashboard` و`DashboardUpdate`، و`height` في `Widget` و`WidgetUpdate`، مطابقة لـ`bi-store`.
* `features/admin/dashboards/dashboardInput.ts` (+ اختبار): اللوحة الجديدة `seamed`، والتعديل يعيد الشكل المحفوظ.
* `features/editor/filterInput.ts` (+ اختبار): حفظ الفلاتر يعيد الشكل المحفوظ.
* `features/editor/widgetInput.ts` (+ اختبار): البطاقة الجديدة بارتفاع 1 للمؤشر و2 لغيره، والتعديل يحفظ الارتفاع.
* `features/editor/widgetList.ts` (+ اختبار): `HEIGHTS` و`height` في `toWidgetUpdate`.
* `features/editor/layoutInput.ts` (+ اختبار، جديد): قائمتا الشكل والارتفاع وأسماؤهما، وجسم حفظ الشكل.
* `features/editor/LayoutSection.tsx` (جديد): قائمة "شكل البطاقات" (متلاصقة أو منفصلة) في محرر اللوحة.
* `features/editor/SizeSelect.tsx` (جديد): قائمة العرض وقائمة الارتفاع (صغير، متوسط، كبير) جنباً إلى جنب في صف البطاقة.
* `features/dashboards/grid.ts` (+ اختبار): `boardClass` للشكلين، و`rowSpanClass` لامتداد الصفوف، وصفوف بارتفاع `--board-row` (152px).
* `features/dashboards/WidgetCard.tsx`: الإطار حسب الشكل، والمحتوى الأطول يمرّر داخل البطاقة.
* `i18n/ar.json`: نصوص الشاشات الجديدة، وحُذف `filters.no_value` الذي لم يعد مستعملاً، و`widgets.width` صار "العرض".
* `docs/reports/web-design.md` و`docs/reports/web-design/*.png`: هذا التقرير وصوره.

## البرهان: الحجم
| | قبل (`20b8dbf`) | بعد |
| --- | --- | --- |
| أول تحميل: CSS + JS (gzip) | 4.08 + 132.01 = 136.09 KB | 8.26 + 137.23 = 145.49 KB (+9.4 KB: المكوّنات الجديدة في الهيكل والـtokens) |
| كل الحزم (gzip) | 338.65 KB | 354.88 KB (+16.2 KB؛ صفحة اللوحة 7.31 KB بدل 2.33 لأن فيها اللوحة الجانبية ومظلّل SQL) |
| ملفات الخطوط | لا شيء (خط النظام) | 5 ملفات، 119.3 KB (اليمامة 29.1 عربي و28.1 لاتيني و19.1 موسّع؛ JetBrains Mono 31.3 لاتيني و11.6 موسّع) |

الخطوط بـ`unicode-range`، فالصفحة العربية تحمّل عادةً ثلاثة ملفات (نحو 89 KB) لا خمسة، وتُخزَّن مع بقية الأصول المرقّمة.

## الفحوص (البند د)
`just check` كاملاً بعد آخر commit وبعد `git merge main`، مع `CARGO_TARGET_DIR=../target` (المجلد المشترك): **نجح (exit 0)**.

| الفحص | النتيجة |
| --- | --- |
| `scripts/check-rules.sh --self-test` ثم `check-rules.sh` | نجح |
| `cargo fmt --all -- --check` | نجح |
| `cargo clippy --workspace --all-targets -- -D warnings` | نجح |
| `cargo test --workspace` | نجح: 391 اختباراً بلا فشل |
| `npm run typecheck` | نجح |
| `npm run lint` | نجح بلا تحذير |
| `npm run test` | نجح: 201 اختباراً في 33 ملفاً (كانت 182 في 29) |
| `npm run build` | نجح |
| كاشف Impeccable `detect --json frontend/src` | `[]` بلا نتائج |
| `just mem` | لم يُشغَّل: المسار لا يمس مسار الاستعلام (AGENTS هـ-4) |
| `just test-db` | لم يُشغَّل: لا تغيير في Rust |

**اختبارات جديدة أو معدّلة:** `palette.test.ts` (ألوان السلاسل)، و`sqlHighlight.test.ts` (التلوين وحفظ الأسطر)، و`currentProject.test.ts` و`initial.test.ts` (المشروع الحالي والحرف الأول)، و`layoutInput.test.ts` (الشكل)، و`grid.test.ts` (امتداد الأعمدة وامتداد الصفوف `rowSpanClass` وشكلا اللوحة)، و`format.test.ts` (وحدات المحور والناقص الحقيقي)، و`kpi.test.ts` (القيمة السابقة)، و`chartConfig.test.ts` (الرسم من اليسار لليمين، وسماكة الخطوط، وبلا نقاط)، واختبارات الإدخال (`layout` و`height` في أجسام الحفظ). ثلاثة اختبارات قديمة تغيّر ما تثبته لأن `DESIGN.md` غيّر السلوك، لا لإضعافها: اتجاه محور الزمن في الصفحة العربية (صار من اليسار لليمين)، ونقاط الخط (لا نقاط بعد اليوم)، وعلامة الناقص في النسبة (صارت U+2212).

## التحقق البصري
البيئة: MySQL 8.4 من `scripts/test-db.compose.yml` باسم compose `mijhar-design-db` على 33141 (عبر `docker-compose` المستقل، فإضافة `docker compose` غير مثبتة)، فيها قاعدة `shop` تجريبية (5 مدن، 400 عميل، 9000 طلب على 90 يوماً) ومستخدم `reader` بـ`SELECT` فقط. الخادم `--features dev-login` على `127.0.0.1:8089` مع `PUBLIC_URL=http://web-design.localhost:5182`، وVite على 5182. اللوحة "مبيعات الشهر" فيها 11 بطاقة من الأنواع الستة، منها بطاقة على جدول غير موجود (خطأ) وبطاقة بلا صفوف (فراغ)، ومستخدم مشاهد للتحقق من اختفاء اللوحة الجانبية.

الالتقاط: `impeccable shot` للقطات الثابتة أثناء العمل. الحالات التي تحتاج نقراً (التحديد، اللوحة المنزلقة، الدرج، الوضع الفاتح، التحميل) التقطتُها بسكربت `puppeteer-core` مؤقت في مجلد العمل خارج المستودع على Chrome المثبت، لأن `impeccable shot` لا ينقر. الصور في `docs/reports/web-design/`، وصور المرجع بالبادئة `comp-` من `dashboard-comp.html?clean` بالمقاسات نفسها.

| الصورة | المرجع | ما يطابق | ما يختلف ولماذا |
| --- | --- | --- | --- |
| `dashboard-dark-1440.png` | `comp-dark-1440.png` | الأعمدة الثلاثة، والشريط 48px، والشجرة، والمسار والعنوان والأزرار، والشبكة بخطوط 1px، والمؤشرات بخط الأرقام والمثلث و"مقابل"، والخط بلون التمييز والسابق بالرمادي، وقائمة الأعمدة، والجدول | لا بحث ⌘K ولا "جديد" ولا فترة مقسّمة ولا "بيانات تجريبية" ولا "ر.س" (لا أساس في الخطة أو الـAPI). الفلتر شريحة واحدة لأن فلاتر اللوحة نص أو رقم أو تاريخ لا فترة. أسماء السلاسل والأعمدة كما في SQL (`revenue`) لأن الـAPI لا يعيد تسميات |
| `dashboard-light-1440.png` | `comp-light-1440.png` | القيم الفاتحة كما في `DESIGN.md`، والتمييز الأغمق | كالسابق |
| `dashboard-dark-390.png` و`dashboard-light-390.png` | `comp-dark-390.png` | الشريط اللاصق 52px وزر القائمة، والمؤشرات اثنان في الصف، والرسوم بعرض كامل، والأدوات ظاهرة دائماً، ورقم المؤشر 22px، وإخفاء المفتاح ووقت التحديث | — |
| `inspector-1440.png` | `comp-dark-1440.png` | عمود 360px، والعنوان والنوع، وSQL بألوانه وأرقام أسطره، والقائمة، والمعاينة، والزران المتساويان، والحذف المعزول، والتحديد بحلقة داخلية، وتلميح الرسم والخط العمودي | لا تبويبات (النتيجة، العرض) ولا "وقت التنفيذ" (لا أساس في الـAPI). المصدر اسم المشروع لا "MySQL 8.0" لأن الـAPI لا يعيد إصدار القاعدة. زر الإغلاق يظهر في اللوحة المنزلقة فقط، لأنه في العمود الثابت لا يغلق شيئاً |
| `sheet-1100.png` | `comp-sheet-1100.png` | لوحة من الأسفل 640px بزاويتين 10px ومقبض وستارة 50% | — |
| `drawer-390.png` | `comp-drawer-390.png` | درج من البداية بعرض 300px أو 86% وزر إغلاق وستارة | — |
| `states-error-empty-1440.png` و`states-loading-1440.png` | `comp-states-1440.png` | التحميل بشكل البطاقة، والخطأ بالسبب و"رمز الخطأ:" وزر الإعادة و"عرض الاستعلام"، والفراغ يعلّم الخطوة التالية | الفراغ يقترح "مسح الفلاتر" حين تكون مطبقة فقط، ولا "آخر 90 يوماً" لأن الفلاتر ليست فترات |
| `spaced-1440.png` | `comp-spaced-1440.png` | مسافة 12px وإطار وزاوية لكل بطاقة، والتحديد يلوّن الإطار | — |
| `viewer-1440.png` | — | المشاهد: لا لوحة جانبية ولا `<>` ولا "تعديل" ولا شاشات الإدارة، واللوحة بالعرض كله | — |
| `explorer-1440.png` و`explorer-390.png` و`admin-users-1440.png` و`editor-1440.png` و`widget-editor-1440.png` و`login-1440.png` | لا مرجع لها | الحقول والأزرار والجداول والروابط بالمكوّنات نفسها | — |

## الافتراضات والأسئلة المفتوحة
1. **لم يُبنَ لعدم وجود أساس** (أسئلة للمدير): البحث ⌘K، وزر "جديد" العام، و"وقت التنفيذ"، وتبويبا "النتيجة" و"العرض"، والفترة المقسّمة، ووسم "بيانات تجريبية" (لا مؤشر في الـAPI أن البيانات تجريبية)، ووحدة "ر.س" بجانب الرقم.
2. **بُني بأساس أراه كافياً، ويُراجع:** "نسخ الرابط مع الفلاتر" (الرابط يحمل الفلاتر أصلاً، المبدأ 2 في `PRODUCT.md`)، و"تحديث كل البطاقات" (تجميع لزر التحديث الموجود في كل بطاقة)، و"تعديل" يفتح محرر اللوحة الموجود.
3. **ألوان الرسم بعد سلسلتين وفي الدائري:** `DESIGN.md` لا يعرّفها ويذكرها سؤالاً مفتوحاً. اخترت درجات من لون التمييز نحو لون اللوحة، حتى يبقى لون واحد للمعنى. يحتاج قرار المالك، ومعه السؤال في `DESIGN.md` عن تبعية الرسم للون العميل.
4. **سلسلة أعمدة واحدة قائمة أفقية** كما في المرجع (اسم، عمود، قيمة)، وأكثر من سلسلة أعمدة رأسية في Chart.js. لوحة بأعمدة زمنية (يوم بيوم) بسلسلة واحدة ستظهر قائمة طويلة تمرّر داخل البطاقة.
5. **وحدة الصف 152px:** تسع بطاقة مؤشر في صف، والرسم في صفين (305px)، والجدول في ثلاثة. لم يحددها `DESIGN.md`. الحالات الأربع تملأ البطاقة بدل الحد الأدنى 290px، لأن الصفوف الثابتة تمنع القفز أصلاً.
6. **في الخلايا الضيقة** (أقل من 240px، كأربعة مؤشرات بجانب اللوحة الجانبية) يصغر رقم المؤشر إلى 22px قيمة الجوال، وفي رؤوس أقل من 340px يختفي وقت التنفيذ ليبقى العنوان. قرار شكلي لم يحسمه `DESIGN.md`.
7. **الشكل عند 1240 فأقل:** لا تحديد ظاهر على البطاقة (كما في المرجع)، وطبّقته على الشكل المنفصل أيضاً.
8. **البطاقة المحددة افتراضياً** للمدير هي الأولى في الترتيب، حتى لا يبقى العمود فارغاً.
9. **مسار Impeccable للمراجع المصوّرة** (`build-phase` بمراحله ولوحاته) لم يُشغَّل: المرجع هنا صفحة HTML معتمدة و`DESIGN.md` هو العقد، لا صورة تُقاس. استعملت `context` و`craft-floor` و`shot` و`detect`. ملاحظة `CONTEXT_STALE` عن `.impeccable/design.json` (أقدم من `DESIGN.md`) لم أعالجها لأنها خارج حدود المسار.
10. **تواريخ المستعرض الطويلة** (`DATETIME`) تُقص من بدايتها في خلية عرضها 160px، لأن الخلية من اليمين لليسار والقيمة من اليسار لليمين. كان كذلك قبل المسار، ولم أغيّره لأن إصلاحه يمس اتجاه كل خلية.
11. **أيقونة أدوات المؤشر في الجوال** تظهر دائماً كما يطلب `DESIGN.md`، فتغطي نهاية العنوان الطويل.
12. **ما يخص الخادم:** لا شيء. مكتبة `puppeteer-core` ثُبّتت مؤقتاً في مجلد عمل خارج المستودع لالتقاط الصور، وليست في `package.json`.
13. **التنظيف بعد الدمج:** أوقفت الخادمين، وحذفت حاوية `mijhar-design-db` وحجمها. المسار بنى في `../mijhar-wt/target` المشترك كما يطلب ملف المسار، فلا `target/` خاص به.

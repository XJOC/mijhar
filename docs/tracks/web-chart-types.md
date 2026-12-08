# المسار: web-chart-types

| | |
| --- | --- |
| المرحلة | الإصدار الثاني، مطابقة Metabase، البند 2: الواجهة (الخطة 2.17) |
| الفرع | `track/web-chart-types` |
| الـworktree | `../mijhar-wt/web-chart-types` |
| يعتمد على | `main` بعد commit الخطة 2.17. التحقق البصري ينتظر دمج `store-tabs` |
| يعمل بالتوازي مع | `store-tabs` و`server-filter-values` (Rust)، و`web-filter-values` و`web-tabs` (واجهة) |

## الهدف
أنواع الرسم الخمسة الجديدة في اللوحة وفي محرر البطاقة: المؤشر بسلسلة زمنية، والأعمدة الأفقية، والأعمدة مع خط، والقمع، والعدّاد وشريط التقدم.
* **الشكل:** `docs/design/charts-comp.html`، وقواعده في `docs/design/charts.md` (قسم Rules for DESIGN.md، وجدول أعمدة النتيجة، وجمل مشاكل البطاقة).
* **العقد:** `PROJECT_PLAN.md` القسم 8: قائمة `chart_type`، وحقول `visual_config` الجديدة. الواجهة ترسل وتقرأ هذه الأشكال حرفياً.

الصفحة المرجعية مرسومة بـSVG وHTML. في المنتج: الأعمدة مع خط بـChart.js، والباقي SVG أو HTML وCSS كما تقول `charts.md`. لا مكتبة جديدة.

## الملفات المسموح تعديلها
* `frontend/src/features/dashboards/charts/**`، و`frontend/src/features/dashboards/WidgetBody.tsx`
* `frontend/src/features/editor/`: `TypeTiles.tsx` و`chartTypes.ts` و`SettingsColumn.tsx` و`ColumnsGroup.tsx` و`widgetInput.ts` و`useCardDraft.ts` و`PreviewCard.tsx`، وملفات جديدة لإعدادات كل نوع، واختباراتها
* `frontend/src/api/types.ts`: `ChartType` و`VisualConfig` وحدهما
* `frontend/src/i18n/ar.json`: إضافة مفاتيح فقط
* `DESIGN.md`: نقل قسم Rules for DESIGN.md من `charts.md` إلى مكانه، بلا تغيير في غيره
* `docs/reports/web-chart-types.md` و`docs/reports/web-chart-types/*.png`

**الممنوع:** لا تلمس `crates/` ولا `styles/tokens.css`، ولا التبويبات وبطاقة النص وقائمة الفلتر (مساران آخران يبنيانها). لا حزمة جديدة.

## الشرائح (commit لكل شريحة، والاختبار الفاشل أولاً)

### 1. الأنواع والحساب
* `ChartType` و`VisualConfig` في `api/types.ts` كما في العقد.
* دوال صافية لكل نوع: من نتيجة الاستعلام والإعداد إلى ما يُرسم، ومعها جملة مشكلة البطاقة حين لا تصلح الأعمدة.

**اختبارات `vitest`:** كل صف في جدول "Result columns each type reads" في `charts.md`، وكل جملة في "New card problems"، وسلسلة بصف واحد، وقيمة فوق الهدف وفوق الحد الأعلى، وقمع مرحلته الأولى صفر، وأرقام `DECIMAL` النصية تبقى بخاناتها.

### 2. الرسم في اللوحة
كل نوع بحالاته الأربع وبمقاساته، كما في الصفحة المرجعية. النص البديل لقارئ الشاشة لكل نوع.

### 3. محرر البطاقة
منتقي الأنواع الأحد عشر، وإعدادات كل نوع جديد، ووضع "قيمة واحدة | سلسلة زمنية" في المؤشر. الحفظ يرسل الحقول الجديدة حين تلزم نوعها فقط.

**اختبارات `vitest`:** ما يُرسل عند الحفظ لكل نوع، وبطاقة قديمة بلا الحقول تُفتح وتُحفظ بلا تغيير.

## الأداء والمبادئ
* **الأداء:** كود كل نوع جديد لا يدخل الحزمة الأولى: يُحمَّل حين تظهر بطاقة من نوعه (القسم 2، البند 8). اكتب في التقرير حجم الحزمة الأولى من `npm run build` قبل المسار وبعده. لا استعلام إضافي: كل نوع يُرسم من نتيجة تشغيل واحد.
* **DRY:** تنسيق الأرقام ورمز الريال وألوان السلاسل وحالات البطاقة من الدوال والمكوّنات الموجودة.
* **YAGNI:** ما في "What is not carried over" وفي الأسئلة المفتوحة في `charts.md` لا يُبنى (الأعمدة المكدسة، ونطاقات غير الثلاثة).

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* كاشف Impeccable: `.claude/skills/impeccable/scripts/impeccable detect --json frontend/src` بلا نتائج.
* **تحقق بصري، بعد أن يصل `store-tabs` إلى `main`** (الملف `crates/bi-store/migrations/004_tabs_cards.sql` موجود بعد `git merge main`). إن لم يصل حين تنتهي مما سبق، لا تدمج: أنهِ ردّك بسطر أوله `WAITING FOR SERVER`، والمحادثة التي أطلقتك تعيدك حين يُدمج.
  * **الإعداد:**
    * قاعدة MySQL من `scripts/test-db.compose.yml` باسم compose `mijhar-chart-types-db` ومنفذ 33341.
    * الخادم: `cargo run -p bi-server --features dev-login` على `BIND_ADDR=127.0.0.1:8139`، مع `PUBLIC_URL=http://web-chart-types.localhost:5197`.
    * الواجهة: `DEV_API_PROXY=http://127.0.0.1:8139 npx vite --host 127.0.0.1 --port 5197`.
  * **الصور:** بالوضع الداكن، بعد تحميل الخط، بحجم الشاشة لا الصفحة كاملة: لوحة فيها الأنواع الخمسة بالمقاس 1440x900، وهي نفسها بالمقاس 390x844، ومحرر البطاقة على نوع العدّاد.
  * **المكان:** `docs/reports/web-chart-types/`، بصيغة PNG، وكل صورة تحت 400 KB.
* **قاعدة القرص (AGENTS.md و-10):** مسار واجهة، فيبني الخادم في المجلد المشترك `CARGO_TARGET_DIR="$PWD/../target"`، وقبل أول `just check` ينفّذ `cargo clean -p bi-engine -p bi-store -p bi-server -p metabase-import`. مسارات أخرى تبني هناك: إن فشل الفحص بملف ناقص في `target`، أعده. بعد الدمج أوقف الخادمين واحذف حاويات Docker التي أنشأتها.
* ادمج نفسك حسب AGENTS.md القسم و-2. مسارا `web-tabs` و`web-filter-values` يضيفان سطوراً إلى `WidgetBody.tsx` و`api/types.ts` و`ar.json` و`DESIGN.md`: عند التعارض أبقِ سطور الطرفين.
* تقرير الإغلاق في `docs/reports/web-chart-types.md`.

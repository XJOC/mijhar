# دراسة الأداء والحجم بعد تحديث الشبكة

فوّض المالك القياس والتنفيذ والدمج المحلي. الأساس `4bc29dba` في `../mijhar-wt/perf-main` على `track/perf-main`. لا نشر ولا تبعيات جديدة. لا يتغير التصميم ولا الحدود ولا دقة الخلايا أو معاملة التواريخ.

## نطاق الملفات المأذونة بحسب القياس

- هذا الملف و`docs/reports/perf-main.md` للنطاق والنتائج وطريقة التكرار.
- `scripts/mem-load.sh` للمئين 99 فقط و`scripts/perf-bundle.mjs` لحساب أحجام البداية.
- `crates/bi-engine/src/json.rs` و`crates/bi-engine/src/csv.rs` لتكلفة المرور على النصوص واختبارات التكافؤ. `crates/bi-engine/src/limits.rs` إن ثبت احتياج المخزن.
- `frontend/src/App.tsx` و`frontend/src/features/auth/AuthGuard.tsx` و`frontend/src/features/dashboards/DashboardPage.tsx` و`frontend/src/features/dashboards/DashboardScreen.tsx` و`frontend/src/features/dashboards/DashboardPage.test.tsx` لتوقيت تحميل التطبيق واللوحة. `frontend/vite.config.ts` لتجربة تجميع الأجزاء فقط.
- `Dockerfile` و`deploy/mijhar.service` و`docs/deploy/install.md` إن أثبتت إعادة القياس تحسناً في تخصيص ذاكرة Linux دون خسارة.

## القبول

- بناء إصدار للقياس فقط، بالتتابع مع فحص المساحة، في `CARGO_TARGET_DIR="$PWD/target"` لتعديل Rust وفي Colima المعزولة. لا تنظّف إلا ما أنشأته. لا تقرأ بيانات التجربة. الخادمان 8342 و8343 والواجهة 5382 وقواعد البيانات 33682 إلى 33684 محلياً بعد فحص التوفر أو شبكة Docker خاصة. استعمل بذور المشروع ذات 200 ألف صف في MySQL وMariaDB وPostgreSQL وSQLite.
- سجّل قياس البداية قبل الشيفرة. قارن الأحجام والمئينات والذاكرة بنفس الحمل. قِس `just mem-linux` على arm64 بكامل الحمل 226 طلباً و60 ثانية هدوء وحد 50 MiB، و`just mem` بقاعدة حقيقية. افصل المقارنة التاريخية للإصدار 2.4.0. افحص صحة كل رد قبل اعتماده.
- نفّذ كل تحسين على حدة وراجع الفروق وأعد ما لا تثبت فائدته. افحص اللوحات الصغيرة والكبيرة والحالات واللغتين والمظهرين والجوال في المتصفح. لا تضاعف طلبات القاعدة. شغّل `just check` بعد `git merge main` وتحقّق من نظافة الفرعين وادمج محلياً بالتقديم السريع فقط.

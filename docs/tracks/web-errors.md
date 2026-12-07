# المسار: web-errors

| | |
| --- | --- |
| المرحلة | 5 (تكملة هيكل الواجهة) |
| الفرع | `track/web-errors` |
| الـworktree | `../mijhar-wt/web-errors` |
| يعتمد على | `web-shell` و`server-auth` (مدموجان) |

## الهدف
سد ما تركته تقارير الإغلاق في الواجهة: ترجمة كل رموز الخطأ التي يرسلها الخادم، وعرض خطأ الدخول، والتحويل عند انتهاء الجلسة. المرجع: `docs/reports/server-auth.md` و`docs/reports/web-shell.md` و`docs/reports/engine-guard.md` و`docs/reports/engine-output.md`، والقسم 2 البند 7 في `PROJECT_PLAN.md`.

## الملفات المسموح تعديلها
* `frontend/**`
* `scripts/check-rules.sh`: إضافة قاعدة واحدة وحالتها في `--self-test`، بلا تعديل قاعدة موجودة.

لا تلمس `crates/`. لا حزمة جديدة.

## قواعد خاصة بالمسار
* رموز الخطأ مصدرها Rust: كل نص يعيده `fn code` في `crates/*/src` (`EngineError` و`StoreError` و`AppError` و`LoginError`). لا تخترع رمزاً، ولا تترجم رمزاً لا يرسله الخادم، إلا `errors.network` و`errors.unknown` الموجودين.
* نص الخطأ بالعربية يقول للمستخدم ماذا حدث وماذا يفعل، بلا مصطلح داخلي. مثال: `sql_other_database` يصير "الاستعلام يقرأ من قاعدة غير قاعدة هذا المشروع".
* إعدادات React Query الإلزامية في `api/queryClient.ts` (`refetchOnWindowFocus` و`staleTime` و`retry`) لا تتغير. المسموح فيه: إضافة معالجة 401 فقط.

## الشرائح (commit لكل شريحة على الأقل)

### 1. ترجمة كل الرموز
مفتاح `errors.<code>` في `ar.json` لكل رمز موجود في Rust الآن.

### 2. قاعدة في `check-rules.sh`
كل رمز يعيده `fn code` في `crates/*/src` له مفتاح `errors.<code>` في `frontend/src/i18n/ar.json`، وإلا فشل الفحص باسم الرمز والملف. هكذا لا يضيف مسار خادم رمزاً بلا ترجمة.

### 3. خطأ الدخول
`LoginPage` يقرأ `?error=<code>` ويعرض ترجمته فوق زر الدخول. رمز غير معروف يعرض `errors.unknown`. القيمة لا تُعرض كما هي أبداً.

### 4. انتهاء الجلسة أثناء العمل
أي طلب يرد `401` (استعلام أو تعديل) يمسح كاش React Query ويحوّل إلى `/login`، من مكان واحد. لا تكرار للمنطق الموجود في `AuthGuard` و`LogoutButton`: وحّده.

## شرط القبول
* `just check` يمر في الـworktree (شغّل `cd frontend && npm ci` مرة واحدة قبله).
* حذف مفتاح واحد من `ar.json` مؤقتاً يُفشل `scripts/check-rules.sh` باسم الرمز (اذكر الناتج في التقرير، ثم أعد المفتاح).
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/web-errors.md` حسب و-11.

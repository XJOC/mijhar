# تقرير إغلاق: web-errors

## ما تغيّر
* `frontend/src/i18n/ar.json`: مفتاح `errors.<code>` لكل رمز يرسله الخادم الآن: 40 رمزاً مختلفاً (26 من `EngineError`، و9 من `LoginError`، و4 من `StoreError`، و3 من `AppError`، و`internal` مشترك بين الثلاثة الأخيرة). أُضيف 37 مفتاحاً، وكانت 3 موجودة (`unauthenticated` و`forbidden` و`not_empty`). كل نص يقول ماذا حدث وماذا يفعل المستخدم.
* `scripts/check-rules.sh`: قاعدة جديدة `error-codes`، وحالتها في `--self-test`، وملف `ar.json` ودالة `fn code` في الـfixture النظيف. لم تُعدَّل قاعدة موجودة.
* `frontend/src/api/errors.ts`: دالة `codeMessage(code)` تترجم رمزاً، و`errorMessage` تستعملها. رمز بلا ترجمة يعطي `errors.unknown`.
* `frontend/src/features/auth/LoginPage.tsx`: يقرأ `?error=<code>` ويعرض ترجمته فوق زر الدخول بـ`role="alert"`. القيمة نفسها لا تُعرض.
* `frontend/src/api/session.ts` (جديد): `endSession(client)` المكان الوحيد الذي ينهي الجلسة: يمسح الكاش ثم ينتقل إلى `/login`.
* `frontend/src/api/queryClient.ts`: أُضيف `QueryCache` و`MutationCache` بمعالج `onError` يستدعي `endSession` عند 401. الإعدادات الثلاثة الإلزامية لم تتغير.
* `frontend/src/features/auth/AuthGuard.tsx`: حُذف `<Navigate>`. عند 401 يعرض Skeleton حتى يتم التحويل.
* `frontend/src/features/auth/LogoutButton.tsx`: نجاح الخروج يستدعي `endSession`، وحُذف فرع 401 لأن المعالج العام يغطيه.

## الفحوص (البند د)
| الفحص | النتيجة |
| --- | --- |
| `scripts/check-rules.sh --self-test` | نجح، ومنه حالة `error-codes` |
| `scripts/check-rules.sh` | نجح |
| `cargo fmt --all -- --check` | نجح |
| `cargo clippy --workspace --all-targets -- -D warnings` | نجح |
| `cargo test --workspace` | نجح، 178 اختباراً |
| `npm run typecheck` و`npm run lint` و`npm run build` | نجحت |

شُغّلت كلها عبر `just check` بعد `git merge main`، والنتيجة exit 0. تقدّم `main` بعدها بـcommit وثائق (`19c2217`، ملفات مسارات جديدة)، فدمجته ثم أعدت `just check` كاملاً على الـcommit المدموج، ونجح أيضاً.

**شرط القبول، حذف مفتاح مؤقتاً:** حذفت `errors.sql_foreign_database` و`errors.internal` من `ar.json`، فكان الناتج:
```
crates/bi-engine/src/error.rs:82: error-codes: sql_foreign_database has no errors.sql_foreign_database in frontend/src/i18n/ar.json
crates/bi-server/src/auth/identity.rs:47: error-codes: internal has no errors.internal in frontend/src/i18n/ar.json
crates/bi-server/src/error.rs:43: error-codes: internal has no errors.internal in frontend/src/i18n/ar.json
crates/bi-store/src/error.rs:25: error-codes: internal has no errors.internal in frontend/src/i18n/ar.json
check-rules: 4 violation(s)
```
ثم أعدت المفتاحين. ومع ملف ترجمة فارغ تُبلغ القاعدة عن 42 موضعاً، أي كل رموز الدوال الأربع.

**لم يُشغَّل:** تجربة في المتصفح مع خادم حقيقي (تحتاج قيم `.env`). سلوك 401 وصفحة الدخول مفحوصان بالأنواع والبناء فقط.

## الافتراضات والقرارات
1. **`AppError` ليس فيه `fn code`:** رموزه (`unauthenticated` و`forbidden` و`internal`) في `fn status_and_code`. القاعدة تقرأ النصوص داخل `fn code` و`fn status_and_code` معاً، وإلا فات رمز يرسله الخادم.
2. **التحويل عند 401 تحميل صفحة كامل** (`window.location.replace('/login')`) لا تنقّل داخل الـrouter، لأن المعالج يعمل من كاش React Query خارج أي مكوّن، والتطبيق يستعمل `BrowserRouter` بلا كائن router يمكن استدعاؤه من الخارج. الأثر: صفحة الدخول تُحمَّل من جديد، مرة واحدة عند انتهاء الجلسة. البديل `createBrowserRouter` يغيّر `App.tsx` كله، فلم أختره.
3. **مثال الرمز في ملف المسار** `sql_other_database` غير موجود. الرمز الفعلي `sql_foreign_database`، وترجمته بالنص المقترح نفسه مع إضافة ما يفعله المستخدم.
4. **`unavailable`** يعني أن حد الاستعلامات المتزامنة أُغلق، وهذا يحدث عند إيقاف الخادم. ترجمته "الخادم يُعاد تشغيله الآن، أعد المحاولة بعد قليل".

## أسئلة مفتوحة
* مسار `server-admin` المفتوح الآن سيفشل في `just check` إن أضاف رمزاً بلا مفتاح في `ar.json`. هذا مقصود، لكنه يحتاج أن يعرف أن `frontend/src/i18n/ar.json` صار ضمن ما يعدّله عند إضافة رمز.

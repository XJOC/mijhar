# تقرير مسار web-password

## ما تغيّر (ملفاً ملفاً)
* `frontend/src/api/client.ts`: `ApiError` يحمل `retryAfterSeconds` من ترويسة `Retry-After` (أرقام الثواني فقط).
* `frontend/src/api/client.test.ts`: اختبار قراءة الترويسة.
* `frontend/src/api/types.ts`: أنواع `AuthMethods` و`SetupRequest` و`PasswordLogin`.
* `frontend/src/App.tsx`: مسار `/setup` وتحميل كسول لصفحتي الدخول والإعداد.
* `frontend/src/features/auth/lazyRoutes.tsx`: غلافا `lazy` مع هيكل تحميل.
* `frontend/src/features/auth/SetupPage.tsx`: صفحة الإعداد الأول (تحقق في المتصفح، تركيز أول حقل خاطئ بما فيه كلمة المرور، حماية من الإرسال المزدوج، نجاح ثم تحويل، "تم الإعداد من قبل").
* `frontend/src/features/auth/LoginPage.tsx`: صفحة الدخول (نموذج دائم، زر OIDC تحت فاصل، التحويل إلى `/setup` حين `setup`).
* `frontend/src/features/auth/LoginAlert.tsx` و`LoginAlert.test.tsx`: مكان واحد للأخطاء، عدّاد القفل mm:ss من `Retry-After` (مخفي عن القارئ مع الدقائق مرة واحدة)، `server_busy`.
* `frontend/src/features/auth/authUi.tsx`: البطاقة والحقول وحقل كلمة المرور (إظهار/إخفاء بتسمية ثابتة و`aria-pressed`) والتنبيه.
* `frontend/src/features/auth/passwordRules.ts` و`.test.ts`: الطول 10 إلى 128 بالأحرف، التوليد (20 حرفاً بلا لبس، `getRandomValues` برفض الانحياز)، تنسيق العدّاد.
* `frontend/src/features/auth/useAuthMethods.ts`, `useAuthRequest.ts`: طلب `/auth/methods` مرة واحدة؛ وطلبات بلا `MutationCache` حتى لا يُنهي 401 (كلمة خاطئة) الجلسة ويعيد تحميل الصفحة.
* `frontend/src/features/auth/loginUrls.ts` و`.test.ts`: رفض `//host` و`/\host` في `return_to`، وتصدير `returnPath`.
* `frontend/src/features/admin/users/UserRow.tsx`: عمود حالة كلمة المرور، زر التعيين/التغيير بجانب "تعطيل"، سطر النجاح، إعادة التركيز بعد إزالة الحوار، تحميل الحوار كسولاً.
* `frontend/src/features/admin/users/PasswordDialog.tsx`: حوار `<dialog>` أصلي، نموذج حقيقي، توليد ونسخ، تحذير الجلسات، ورقة سفلية في الجوال.
* `frontend/src/features/admin/users/focusTrap.ts`: حبس Tab (يشمل التركيز الخارج عن الحوار).
* `frontend/src/features/admin/users/UsersPage.tsx`: عمود "كلمة المرور"، و`relative` على حاوية الجدول لأن نص `sr-only` كان يوسّع الصفحة في الجوال.
* `frontend/src/i18n/ar.json`, `en.json`: مفاتيح جديدة باللغتين (الدقائق بصيغ الجمع: العربية "دقيقتين" للمثنى).
* `DESIGN.md`: قسم Auth card وقواعد الدخول وحوار كلمة المرور.
* `docs/reports/web-password/*.png`: ست لقطات (كلها تحت 150 KB).

## تصحيحات المنسّق الثلاثة
1. حبس التركيز يصمد أثناء الحفظ: الحقل `readOnly` لا `disabled`، والتركيز يبقى على زر الحفظ (`aria-disabled` وما زال قابلاً للتركيز)، وTab من خارج الحوار يذهب إلى أول/آخر عنصر. القرار: Esc و"إلغاء" يُتجاهلان أثناء الحفظ، فلا نجاح متأخر لحوار مغلق.
2. فشل إرسال الإعداد يركّز أول حقل خاطئ دائماً بما فيه كلمة المرور.
3. العربية: "بعد دقيقتين" (`login.minutes.two`) من صيغ `Intl.PluralRules`.

## الفحوص
* `npm run typecheck` و`npm run lint` و`npm test`: نجحت قبل الدمج (النتائج بعد الدمج في آخر الملف).
* فحص بالنظر: خادم خاص على 8191 بقاعدة SQLite فارغة. لُقطات: إعداد عربي 1440 و390، دخول بكلمة خاطئة عربي وإنجليزي، حوار التوليد 1440، ورقة سفلية 390. التركيز عاد إلى زر الصف بعد Esc. لم أختبر بالنظر: عدّاد القفل الحي (429)، وزر OIDC، وحالة `server_busy`؛ غطّتها اختبارات الوحدة للعرض فقط.
* حجم الحزمة الأولى (`index-*.js`): قبل 267.54 KB (gzip 81.35)، بعد 268.70 KB (gzip 81.55). صفحتا الإعداد والدخول (4 و4.5 KB) والحوار (4.7 KB) وملف `authUi` المشترك (7 KB) في ملفات منفصلة تُحمَّل عند الطلب.

## الافتراضات والأسئلة المفتوحة
* `AuthGuard` لم يتغير: الـ401 من `/auth/me` يحوّل إلى `/login` (تحميل كامل)، وصفحة الدخول هي التي تسأل `/auth/methods` وتحوّل إلى `/setup`. النتيجة نفسها بطلب واحد؛ لم أنقل السؤال إلى الحارس لأنه لا يرى الصفحة الجديدة قبل التحويل.
* الشعار العريض المحفوظ في التصميم غير مبني (لا مصدر له في الكود بعد).
* بطاقات الجوال لجدول المستخدمين غير مبنية (خارج الشرائح)؛ الجدول يتمرّر داخل حاويته.

## نتيجة `just check` بعد دمج main
نجح كاملاً (check-rules وfmt وclippy وcargo test وtypecheck وlint وvitest وbuild). الحزمة الأولى بعد الدمج: `index` 268.90 KB (gzip 81.66).

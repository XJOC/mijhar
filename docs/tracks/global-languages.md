# المسار: global-languages

| | |
| --- | --- |
| المرحلة | تقديم مِجهَر منتجاً عالمياً: العربية مدعومة وليست عنوان البيع |
| الفرع | `track/global-languages` |
| الـworktree | `../mijhar-wt/global-languages` |
| يعتمد على | `main` |

## الهدف
الرسالة: "يدعم كل اللغات، والكتابة من اليمين إلى اليسار منها". اللغة الافتراضية للواجهة تصير الإنجليزية، وصفحات المشروع تقدّمه بلغات متعددة. الترجمة المجتمعية ستمر لاحقاً عبر Weblate، ولا يُضاف الآن أي إعداد له أو رابط.

## الشرائح
1. **الإنجليزية افتراضية:** `DEFAULT_LANGUAGE = 'en'`، وبديل `index.ts` باتجاه `ltr`، و`<html lang="en" dir="ltr">`. اختيار المتصفح والاختيار المحفوظ يغلبان الافتراضي، واختبار `chooseLanguage` يغطي ذلك.
2. **README.md وREADME.ar.md:** الشعار والبند الأول في "ماذا تستطيع" بصيغة متعددة اللغات، وقسم "Translate Mijhar" يربط `docs/translating.md`. الأرقام المقاسة لم تتغير.
3. **`docs/translating.md`:** السطر الأول يقول إن الواجهة كاملة بالإنجليزية والعربية، وإن الإنجليزية بديل اللغات غير المدرجة.
4. **`docs/launch-plan.md`:** رسالة عالمية، والعربية جمهور من بين جماهير، والأرقام مطابقة للـREADME، وتسجيل Weblate بنداً ينتظر المالك.

## الملفات المسموح تعديلها
* `frontend/src/i18n/languages.ts` و`frontend/src/i18n/index.ts` و`frontend/src/i18n/index.test.ts` و`frontend/index.html`.
* `README.md` و`README.ar.md` و`docs/translating.md` و`docs/launch-plan.md`.
* `docs/tracks/global-languages.md` و`docs/reports/global-languages.md`.

**الممنوع:** لا Rust (رسائل البريد في `crates/bi-server/src/mail/frame.rs` تبقى بالعربية وخارج المسار)، ولا مكتبة جديدة، ولا إعداد Weblate.

## الفحوص
* `export CARGO_TARGET_DIR="$PWD/../target"` ثم `cargo clean -p bi-engine -p bi-store -p bi-server -p metabase-import` قبل أول `just check`.
* `just check` كاملاً. لا أحرف اتجاه خفية في أي ملف (grep).

## الإغلاق
كما في `AGENTS.md` البند و: دمج `main`، ثم `just check`، ثم `--ff-only`، ثم حذف `target/` الخاص بالمسار إن وُجد.

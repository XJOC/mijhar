# تقرير: sql-entry

طلب المالك (2026-12-10): كتابة SQL على قاعدة كانت مخفية خلف "جديد، ثم سؤال، ثم القاعدة، ثم رابط". صارت مدخلاً مباشراً. واجهة فقط، بلا تغيير في الخادم.

كتب المسار محادثة "زر استعلام SQL"، وتوقفت أثناء الفحص والدمج الذاتي، فأكمل المدير الدمج: `git merge main` ثم `just check` ثم `--ff-only`. التقرير كتبه المدير من الـcommits.

## ما تغيّر (تحت `frontend/src`)
| الملف | ما فيه |
| --- | --- |
| `features/create/newItems.ts` و`newChoices.ts` و`NewButton.tsx` | بند "استعلام SQL" في قائمة "جديد"، يظهر لمن يظهر له "سؤال" بمنطق الظهور نفسه |
| `features/editor/QuestionEditorPage.tsx` | فتح المحرر على SQL مباشرة، والقاعدة من الرابط أو آخر قاعدة مستعملة |
| `features/workspace/data/DatabasePage.tsx` | زر "استعلام SQL" في صفحة القاعدة يفتح المحرر والقاعدة مختارة |
| `i18n/ar.json` و`en.json` | مفتاح النص الجديد |
| الاختبارات | `NewButton.test.tsx` و`newChoices.test.ts` و`QuestionEditorPage.test.tsx` و`DatabasePage.test.tsx` |

## الفحوص
| الفحص | النتيجة |
| --- | --- |
| `just check` بعد `git merge main` | انظر سطر الدمج في `docs/progress.md`؛ لا يُدمج المسار إلا بنجاحه |
| `just mem` | لم يُشغَّل: لا تغيير في الخادم |
| النظر في المتصفح | لم يُجرَّب |

## مفتوح
* لم يُفحص الزر في المتصفح بالعربية والإنجليزية وعلى الجوال.

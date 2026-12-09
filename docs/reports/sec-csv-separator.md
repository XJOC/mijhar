# تقرير إغلاق: sec-csv-separator

المشكلة 5 في `docs/reports/security-review.md`: حماية الصيغ في تصدير CSV كانت تفحص أول حرف في الخلية وحده. Excel يقسم الملف بفاصل القوائم في الجهاز (`;` في أجهزة كثيرة) وكل سطر جديد، ولا يعرف علامة التنصيص إلا في أول الخانة، فكان النص بعد `;` أو سطر جديد يبدأ خانة جديدة قد تُقرأ صيغة. الآن يُسبق كل حرف من الستة (`=` `+` `-` `@` Tab CR) يلي `;` أو `\n` أو `\r` داخل خلية نصية بعلامة `'`، كما يُسبق أول الخلية.

## ما تغيّر

* `crates/bi-engine/src/csv.rs`: `push_field` (دالة الحماية الوحيدة، فيصل الإصلاح إلى تصدير البطاقة والصفوف والمستعرض وأسماء الأعمدة) تمر الآن على بايتات الخلية مرة واحدة وتكتب الأجزاء كما هي مع `""` عند `"` و`'` عند الفاصل المتبوع بحرف صيغة. دالة صغيرة `is_formula_start` تحل محل قائمة الأحرف في `starts_with` فمصدر الأحرف الستة واحد. ستة اختبارات جديدة.
* `docs/reports/sec-csv-separator.md`: هذا التقرير.

لم يُلمس: الأرقام والتواريخ (`guard = false`)، ولا سطر `sep=`، ولا العقد. الحروف التي تُفحص كلها ASCII فقطع النص عندها لا يشق حرفاً متعدد البايتات. لا تخصيص ذاكرة جديد: لا `String` ولا `Vec`، والكتابة إلى المخزن نفسه بشرائح من النص الأصلي.

## الاختبار قبل الإصلاح وبعده

الاختبارات الجديدة في `mod tests`: `formula_after_a_semicolon_is_guarded` (الأحرف الستة بعد `;`)، و`formula_after_a_line_break_is_guarded` (الستة بعد `\n` ثم بعد `\r`)، و`separators_before_ordinary_text_or_at_the_end_are_unchanged` (`;` قبل حرف عادي أو في آخر الخلية لا يتغير)، و`only_the_character_after_each_break_is_guarded`، و`separators_in_numbers_and_dates_are_left_alone`، و`column_names_guard_formulas_after_separators`.

**قبل** الإصلاح (commit `test(engine/csv)` وحده) فشلت أربعة منها:

```
formula_after_a_semicolon_is_guarded: after ; then '='
  left: "a;=x\r\n"
 right: "a;'=x\r\n"
formula_after_a_line_break_is_guarded: '\n' then '='
  left: "\"a\n=x\"\r\n"
 right: "\"a\n'=x\"\r\n"
test result: FAILED. 12 passed; 4 failed
```

**بعد** الإصلاح: `test result: ok. 16 passed; 0 failed` في `csv::`، ومعها الاختبارات القائمة (`negative_numbers_are_left_alone`، و`every_formula_prefix_in_text_is_guarded`، و`column_names_are_guarded_and_quoted`).

## الفحوص

* `just check` (التنسيق، وclippy بـ`-D warnings`، واختبارات Rust، وtypecheck وlint وبناء الواجهة): نجح كاملاً مرتين: قبل كتابة التقرير، ثم بعد `git merge main` الأخير (الذي جلب تقدم `main` بعد بدء المسار). في أول تشغيل فشل اختبار واحد في `bi-store/tests/tabs.rs` (`a_name_outside_one_to_sixty_characters_fails_the_schema`) بـ`database is locked` من SQLite؛ ملف لا علاقة له بتغييري، ونجح الملف كله في ثلاث إعادات متتالية ثم نجح `just check` كاملاً في التشغيل التالي.
* `just mem` بـ`PORT=8201` وMySQL 8.4 مؤقتة (`mijhar-sec-csv-mem` على 33536) مبذورة بـ`scripts/mem-seed.sql`: نجح (`OK`). حمل مزيج الاستعلام (216 طلباً منها 15 تصدير بطاقة CSV وXLSX وعشرة CSV مقطوعة) أجاب كله كما هو متوقع. **RSS: 13.3 MB بعد البدء، 82.0 MB بعد الحمل، 13.9 MB بعد 60 ثانية هدوء** (الحد 50 MB). القياس على macOS (`ps`) فهو اتجاه وليس الرقم الرسمي: لا قيمة لـVmHWM ولا anon ولا file. لم يُشغَّل `just mem-linux` (Docker على Linux).
* **`scripts/mem-load.sh`:** على `main` يرسل `"layout":"seamed"` عند إنشاء اللوحات والخادم يجيب 422 (`invalid_input`). حذفت الحقل مؤقتاً من نسختي لأخذ القياس، ثم أعدت الملف بـ`git checkout -- scripts/mem-load.sh`، فالفرع لا يغيّره. الإصلاح الحقيقي مسؤولية المراجع أو مسار آخر.
* بعد القياس: حُذف `target/release` والحاوية `mijhar-sec-csv-mem`، ولا خادم على 8201. لم يُلمس 8080. `target/` (debug) باقٍ للمراجع.

## هل المشكلة في 1.0.x؟

نعم. `git show v1.0.2:crates/bi-engine/src/csv.rs`: `push_field` هناك مطابقة للنسخة قبل الإصلاح (فحص `starts_with` على أول حرف وحده، والاقتباس عند `,` و`"` و`CR` و`LF`)، فالمشكلة نفسها في 1.0.2. لم أصلح 1.0.x ولم أمس أي فرع غير مساري؛ القرار للمراجع.

## افتراضات وأسئلة مفتوحة

* `\r` يُعدّ فاصلاً وحرف صيغة معاً: في `a\r\rx` يُسبق الـCR الثاني بـ`'` (والخلية مقتبسة لأن فيها CR).
* `\r\n` معاً: الـ`\r` يليه `\n` وهو ليس حرف صيغة فلا شيء يُدرج، ثم `\n` يليه حرف الصيغة فيُسبق. الاختبار `only_the_character_after_each_break_is_guarded` يغطي ذلك.
* القراءة داخل خلية مقتبسة لسطر جديد في Excel تبقى في الخلية نفسها عادة؛ الحماية هنا احترازية كما نص العقد.

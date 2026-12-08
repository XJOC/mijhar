# تقرير: web-i18n-tail

## ما تغيّر
* `frontend/src/i18n/list.ts` (جديد): `joinWith` و`joinList` (ربط بـ`Intl.ListFormat` بلغة الصفحة) و`sizeWords` ("3 من 4 أعمدة وصفان" / "2 of 4 columns and 2 rows").
* `frontend/src/i18n/list.test.ts` (جديد): اختبار لكل من العربية والإنجليزية، بما فيها تحميل الصفحة بالإنجليزية.
* `frontend/src/i18n/ar.json` و`en.json`: مفتاح جديد `list.comma` (الفاصلة بين الجمل: "،" و",").
* `PreviewBoard.tsx` و`TextPreview.tsx` و`readerText.ts` و`ValueListFilter.tsx`: الربط عبر `joinList`/`sizeWords`، بلا "و" ولا "،" في الكود.
* `ValueFooter.tsx` و`BrandMark.tsx`: الفاصلة من `t('list.comma')`.
* `frontend/src/features/dashboards/charts/format.ts` (+ الاختبار): `groupSeparator(locale)`، و`formatNumber` للنص العشري يستعمله بدل الفاصلة الثابتة. الفاصل العشري يبقى نقطة (خارج المطلوب).
* `frontend/src/features/editor/TypeTiles.tsx`: البلاطة بدل الارتفاع الثابت صارت `min-h` مع `min-w-0` و`px-1` وتوسيط ولفّ متوازن، فيلتف "Horizontal bars" على سطرين. لم تتغير الترجمة.
* `scripts/check-rules.sh`: قاعدة `arabic-in-code` (تُفشل حرفاً عربياً في `frontend/src/**/*.ts(x)` خارج `i18n/` والاختبارات، بعد حذف التعليقات)، وثلاث حالات في الاختبار الذاتي (نص، JSX، بعد تعليق) وحالات نظيفة (تعليق عربي، ملف `i18n/`، ملف اختبار، ملف في القائمة).

## قائمة الاستثناءات في القاعدة (`arabic_allowed`)
بيانات عن العربية نفسها:
* `valueSearch.ts`: جدول توحيد الحروف للبحث.
* `filters.ts`: "،" تفصل قيم المرشح المكتوبة.
* `initial.ts`: أداة التعريف "ال" عند أخذ الحرف الأول.

ديون ما زالت تظهر بكل اللغات وملفاتها خارج حدود هذا المسار (لم أعدّلها):
* `TextEditorSettings.tsx`: كلمتا "نص" و"الرابط" في مثال التنسيق.
* `cardLabels.ts` (سطر 39، "و" داخل `cardSizeWords`)، و`WidgetRow.tsx` و`PreviewCard.tsx` و`QueryPanel.tsx` و`ValuesQueryEditor.tsx`: "،" بين أجزاء سطر الحالة.
* العلاج: استعمال `sizeWords` و`t('list.comma')`، ثم حذف السطور من القائمة. يحتاج مساراً يسمح بهذه الملفات.

## الفحوص
* `scripts/check-rules.sh --self-test` و`scripts/check-rules.sh .`: نجحا.
* `vitest` كاملاً (94 ملفاً، 846 اختباراً قبل الشريحة 3 و4) وtypecheck: نجحا. `git merge main`: كان محدّثاً أصلاً. `just check` كاملاً (fmt وclippy وtest وtypecheck وlint وbuild وcheck-rules): نجح (رمز الخروج 0) بعد `cargo clean` للحزم الأربع وبناء Rust في المجلد المشترك. أول تشغيل قُتل فيه اختبار `bi-store query_logs` بإشارة 9 (SIGKILL، دون خلل في الكود)، فنجح وحده ثم نجح `just check` كاملاً في التشغيل الثاني.

## افتراضات وأسئلة
* لم أفحص بالنظر ولا شغّلت خادماً، كما طلب ملف المسار. لفّ البلاطة مبني على التخطيط ولم يُشاهد.
* فاصل الآلاف يعتمد على `NUMBER_LOCALE`، وهي ثابتة 'en-US' للعربية والإنجليزية، فلا يتغير شيء فيهما؛ الأثر للغات المجتمع.

## الجولة الثانية
* `cardLabels.ts` (`cardSizeWords` عبر `joinList`) و`WidgetRow.tsx` و`PreviewCard.tsx` و`QueryPanel.tsx` و`ValuesQueryEditor.tsx` (الفاصلة من `t('list.comma')`): لا عربية ثابتة في الكود. `TextEditorSettings.tsx`: كلمتا المثال من المفتاحين الجديدين `text_editor.format_sample` و`text_editor.format_sample_url` في `ar.json` و`en.json`.
* `scripts/check-rules.sh`: حُذفت المداخل الستة من `arabic_allowed`، فبقيت الثلاثة التي هي بيانات عن العربية (`valueSearch.ts` و`filters.ts` و`initial.ts`).
* النتيجة في العربية لم تتغير، فلم أضف اختباراً فاشلاً جديداً؛ الاختبارات الحالية (847) والفحص الذاتي نجحت. لم يُفحص بالنظر.

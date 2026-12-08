# تقرير المسار import-parity

## ما تغيّر

* `crates/bi-store/src/widget_rules.rs` (جديد): فحص `visual_config` وحدود نص البطاقة وعنوانها، منقولة من الخادم. `visual_config_fits` و`content_fits` و`not_blank`.
* `crates/bi-store/src/decimal.rs` (جديد): `Decimal` منقول من `routes/input.rs` مع اختباراته.
* `crates/bi-store/src/lib.rs`: تسجيل الوحدتين.
* `crates/bi-server/src/routes/admin/widgets.rs`: يستدعي الفحص من `bi-store`، وحُذفت نسخته المحلية. السلوك ورموز الأخطاء كما كانت.
* `crates/bi-server/src/routes/input.rs`: `not_blank` يُعاد تصديره من `bi-store`، وحُذف `Decimal` منه.
* `crates/bi-store/src/repos/tabs.rs`: `insert_all` تكتب تبويبات لوحة جديدة وترفض أقل من تبويبين.
* `crates/bi-store/src/repos/dashboards.rs`: `create_with_tabs` تكتب اللوحة وتبويباتها وبطاقاتها في معاملة واحدة، و`TabInput`.
* `crates/bi-store/tests/widget_rules.rs` و`tests/dashboard_with_tabs.rs` (جديدان): اختبارات الفحص والتبويبات.
* `tools/metabase-import/src/export.rs`: قراءة اسم التبويب، وإعدادات بطاقة اللوحة (النص و`virtual_card`)، ومفاتيح الفلتر، وإعدادات الرسم الجديدة.
* `tools/metabase-import/src/charts.rs` (جديد): نوع الرسم وإعداداته، والرجوع إلى `kpi` إن رفضها الفحص.
* `tools/metabase-import/src/text_cards.rs` (جديد): بطاقات النص والعنوان.
* `tools/metabase-import/src/filter_values.rs` (جديد): القائمة الثابتة واستعلام القيم و`isMultiSelect` والقيمة الافتراضية.
* `tools/metabase-import/src/plan/tabs.rs` و`plan/cards.rs` (جديدان): ترتيب البطاقات وتوزيعها على التبويبات، وجمع البطاقات وملاحظاتها.
* `tools/metabase-import/src/plan.rs` و`convert.rs` و`dashboard_filters.rs` و`classify.rs` و`field_filter.rs` و`field_filter/condition.rs`: وصل ما سبق (العمود الحقيقي يصل إلى متغير الفلتر النصي).
* `tools/metabase-import/src/store.rs` و`main.rs`: الكتابة بتبويبات، وخطأ التبويبات.
* `tools/metabase-import/src/report.rs` و`report/parity.rs` (جديد): أرقام وأسطر التقرير الجديدة.
* `tools/metabase-import/tests/**`: `tabs_and_charts.rs` وبيانات `fixtures/tabs`، وتعديل `import.rs` وبيان `export/cards.json` (نوع `funnel` صار يُنقل، فاستُبدل بـ`sankey` ليبقى الاختبار على نوع غير مدعوم).

## الاختبار الفاشل أولاً
* الشريحة 1: ملف `widget_rules.rs` كُتب قبل الدالتين (فشل البناء: `unresolved import bi_store::widget_rules`)، ثم نُقل الفحص فنجح، وبقيت اختبارات الخادم كما هي وتمر.
* الشريحة 2: `error[E0432]: unresolved import bi_store::repos::dashboards::TabInput` و`cannot find function create_with_tabs`.
* الشرائح 3 و4: اختبارات `charts.rs`: `12 failed` من 13 قبل التنفيذ. اختبارات `text_cards.rs` و`filter_values.rs` و`plan/tabs.rs` كُتبت مع الكود في الخطوة نفسها فلم يُسجَّل لها فشل منفصل.

## نتائج الفحوص
* `just check` كاملاً بعد دمج main (fmt وclippy واختبارات Rust وtypecheck وlint وbuild وcheck-rules): نجح. لم يُشغَّل `just mem` لأن المسار لا يمس مسار الاستعلام.

## قرارات وافتراضات
* بطاقة في لوحة بتبويبات بلا تبويب معروف تذهب إلى أول تبويب.
* تبويب بلا اسم يُسمّى برقمه. الاسم المكرر يأخذ " 2" و" 3"، ويُقصّ الاسم ليبقى ضمن 60 حرفاً.
* فلتر القائمة يأخذ استعلاماً فقط إن كان نصياً، وكل بطاقاته تربطه بالعمود نفسه (والمشروع نفسه) عبر Field Filter. غير ذلك يُذكر في التقرير بسببه (بلا عمود، أكثر من عمود، علامة ` في الاسم، مصدره سؤال).
* `isMultiSelect: false` يجعل `multiple = false`. القيمة الافتراضية تُذكر في التقرير ولا تُنقل.
* التكديس والمقارنة غير "الفترة السابقة" تُذكر في التقرير باسم البطاقة.
* لم يُضف رمز خطأ ولا مكتبة ولا خيار سطر أوامر.

## أسئلة مفتوحة
* لا شيء في العقد تعذّر تنفيذه.

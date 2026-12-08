# تقرير الإغلاق: store-tabs

* **الفرع:** `track/store-tabs`.
* **الـcommits:**
  * `c5d4af5` feat(store): rebuild widgets with tabs, card body and the new chart types (004)
  * `c549ce5` feat(store,server): dashboard tabs with their rule, routes and card tab_id
  * `22fe38d` feat(server): text and heading cards with their body rules; run and export refuse them
  * `d65601a` feat(server): validate the visual_config settings of the new chart types
  * commit هذا التقرير، ثم commit دمج `main` إن تحرّك `main` قبل الدمج (لم يكن قد تحرّك وقت الكتابة).
* **حدود المسار:** كل الملفات داخل القائمة المسموحة، عدا ثلاثة استثناءات أسردها في قسم "ملفات خارج القائمة" أدناه. لا مكتبة جديدة، ولا رمز خطأ جديد، و`Cargo.toml` و`Cargo.lock` و`ar.json` لم تتغير. لم ألمس `DashboardFilter` ولا `crates/bi-server/src/query/**` ولا `frontend/`. لم أفتح `target/` الخاص بالمجلد الرئيسي ولا المنفذ 8080.

## ما بُني (حسب العقد في القسم 6 و8 من الخطة)

* **الترحيل `004_tabs_cards.sql`:** منسوخ من الخطة حرفياً (ملف واحد، يتضمن تعليقاتها العربية كما هي). جدول `dashboard_tabs`، وإعادة بناء `widgets` بالعمودين `tab_id` و`body` ومن غير `CHECK` على `chart_type`، وحفظ روابط `query_logs.widget_id` ثم إعادتها.
* **`ChartType`:** يضيف `Hbar` و`Combo` و`Funnel` و`Gauge` و`Progress` و`Text` و`Heading`. وأضفت `ChartType::is_text()` لأن فحص الحفظ وفحص التشغيل كلاهما يحتاجه. نوع مجهول في القاعدة يُقرأ خطأً (`StoreError::Database(Decode)`) لا قيمة افتراضية.
* **`Widget` و`WidgetInput`:** يضيفان `tab_id` و`body`. نموذج `Tab` جديد في `models.rs`.
* **`repos/tabs.rs` (جديد):** قاعدة التبويبات كلها في هذا الملف، وكل عملية في معاملة واحدة:
  * `add`: تبويب في آخر لوحة فيها تبويبات، أو تبويبان معاً (`first_name` أولهما وتنتقل إليه كل البطاقات) للوحة بلا تبويبات. يرد التبويب `name` (الثاني في الحالة الثانية).
  * `update`: تسمية وترتيب. المكان الجديد يُحسب بين تبويبات اللوحة، والبقية تُرقَّم من 0 حوله.
  * `delete`: مع `move_to` تنتقل البطاقات إلى آخر ذلك التبويب بترتيبها، وبدونه تُحذف معه. من تبويبين: يُحذف الآخر وتبقى بطاقاته بلا تبويب. تبقى التبويبات المتبقية مرقّمة من 0 دون فجوات. يرد رقم اللوحة ليُسقط الخادم كاشها.
  * `check_card_tab`: تبويب البطاقة عند الحفظ (من اللوحة نفسها إن كان لها تبويبات، وبلا تبويب إن لم يكن).
  * `TabError`: `Refused(&'static str)` لمخالفة القاعدة (يحوّلها الخادم إلى `422 invalid_input`)، و`Store(StoreError)` لغيرها. لم أضف متغيراً إلى `StoreError` لأن `error.rs` خارج القائمة.
* **المسارات:** `routes/admin/tabs.rs` (جديد): `POST /admin/dashboards/:id/tabs` و`PUT /admin/tabs/:id` و`DELETE /admin/tabs/:id?move_to=`. و`GET /dashboards/:id` يردّ `tabs` ومعه `tab_id` و`body` في كل بطاقة (للمدير ولغيره). استعلام واحد إضافي على SQLite لفتح اللوحة (قراءة التبويبات).
* **بطاقة النص والعنوان:** فحص الحفظ في `routes/admin/widgets.rs` (`content_is_valid`) بكل القواعد في القسم 8. `run` و`export` يردان `422 invalid_input` في `Target::open`، بعد فحص الصلاحية وقبل `runnable_source`، فلا يصل شيء إلى مشروع ولا يُكتب `query_logs`، ولو كان المشروع معطّلاً أو بلا رابط.
* **حقول `visual_config` الستة:** مضافة إلى `VisualConfig` اختيارية (`Option`) وبلا كتابة في JSON حين تغيب، فبطاقة قديمة تُقرأ وتُكتب كما كانت. النوعان `KpiMode` و`Better`، و`Goal` (شكلان لا يجتمعان: يُرفض الجمعان عند فك JSON)، و`Range`. الفحص في `routes/admin/widgets.rs` (`settings_fit`) بجانب `money_is_valid`. الأرقام العشرية النصية تُقارَن بالأرقام لا بالنص (`Decimal` في `routes/input.rs`)، فلا يضيع رقم ولا يُستعمل `f64`.

## الاختبار الفاشل أولاً

**الشريحة 1 (الترحيل والأنواع).** كُتبت الاختبارات قبل الكود فلم تُترجم (`ChartType::Hbar` و`Widget::tab_id` و`WidgetInput::body` غير موجودة). بعد أن اكتمل الكود وجرّبت اختبارات الترحيل **بلا ملف `004`** (نقلته مؤقتاً وأعدته):

```
migrations: test result: FAILED. 0 passed; 6 failed
widgets:    test result: FAILED. 1 passed; 10 failed
```

كل الفشل لأن القاعدة بلا العمودين `tab_id` و`body` و`chart_type` ما زال بـ`CHECK`، ومنها `a_chart_type_the_enum_does_not_know_is_read_as_an_error` (التحديث إلى `'donut'` يرفضه `CHECK`).

**الشريحة 2 (التبويبات).**

* المخزن: `error[E0432]: unresolved import bi_store::repos::tabs` ثم أخطاء `[Tab]` من غياب `tabs::list`.
* المسارات: بعد تسجيل ملف الاختبار وقبل المعالجات: `test result: FAILED. 0 passed; 9 failed`، مثل `left: 404, right: 201` (المسار غير موجود) و`left: 422, right: 201` لبطاقة بـ`tab_id`.

**الشريحة 3 (النص والعنوان).** قبل فحص المحتوى: `test result: FAILED. 2 passed; 7 failed`. منها `left: 422, right: 201` لنص صالح، ودليل مهم: `a_chart_cannot_carry_a_body` أعطت `left: 500, right: 422`، أي أن بطاقة عادية معها `body` كانت تسقط عند `CHECK` القاعدة بـ`500`. اختبارا "مخالفة" نجحا قبل الكود لأن `title` الفارغ كان مرفوضاً أصلاً.

**الشريحة 4 (`visual_config`).**

* اختبارات `bi-store/tests/visual_config.rs` (4 اختبارات) **نجحت فور كتابتها**: أنواع الحقول كانت قد دخلت `json_fields.rs` في commit الشريحة 1. هي تثبّت قراءة القديم وكتابته بلا تغيير وشكل `goal`، لا أنها اختبارات فاشلة أولاً.
* اختبارات المسارات (11 اختباراً في `visual_config_tests.rs`): كلها فشلت قبل الفحص، مثل `goal in kpi: left: 201, right: 422` و`{"value":"0"}: left: 201, right: 422` و`combo: left: 201, right: 422` (بلا `lines`).
* اختبارات `Decimal` الثلاثة في `input.rs` كُتبت مع الدالة نفسها لا قبلها.

## نتائج الفحوص

* `just check` كاملاً: **نجح** (الخروج 0): `check-rules` (اختبار ذاتي ثم الفحص)، و`cargo fmt --all -- --check`، و`cargo clippy --workspace --all-targets -- -D warnings`، و`cargo test --workspace` (553 اختباراً ناجحاً، 0 فاشل، 0 مُهمَل)، و`npm run typecheck` و`lint` و`test` و`build`.
* `just mem`: **نجح** (الخروج 0): بعد 60 ثانية هدوء **8.7 MB** (بعد الإقلاع 12.4 MB، وبعد الحمل 12.5 MB)، والحد 50 MB. الحمل كان على `/health` وحده لأن `MEM_DB_URL` غير مضبوط، والسكربت يطبع ذلك صراحة: **مسار الاستعلام لم يُقَس**، فلا أدّعي أن التغيير في `routes/widgets.rs` (سطر الرفض في `Target::open`) قيس تحت حمل. المنفذ `18177` بدل الافتراضي. حُذف `target/release` بعده.
* الاختبارات الحية على MySQL (`just test-db`): **لم تُشغَّل**، وليست في بوابة هذا المسار. لم يمسّ المسار محرك المشروع ولا `bi-engine`.
* لم أشغّل الخادم ولا الواجهة بصرياً: مسارات الواجهة (`web-tabs` و`web-chart-types`) هي من تتحقق بصرياً بعد دمجي.

## ملفات خارج القائمة المسموحة (وسبب كل منها)

1. **`crates/bi-server/src/routes/{tab_tests,tab_delete_tests,card_tab_tests,text_card_tests,visual_config_tests}.rs` (جديدة، اختبارات فقط، تُسجَّل في `routes/mod.rs`):** على نمط `widget_project_tests.rs` الموجود. السبب أن `check-rules` يعدّ ملفاً بلا `#[cfg(test)]` مثل هذه "كوداً" ويحدّه بـ350 سطراً، وأن `routes/admin/widgets.rs` كان عند 350 سطراً أصلاً. لو وُضعت في ملفات الإنتاج لتجاوزتها.
2. **`tools/metabase-import/tests/import.rs`:** سطر واحد (`..Default::default()` في بناء `VisualConfig`) فرضه المترجم بعد إضافة الحقول. الملف ليس تحت `src/**` المسموح. سلوك النقل لم يتغير.
3. **`crates/bi-store/tests/db.rs`:** تغيير توقعات قائمة الجداول لتضم `dashboard_tabs` (داخل `crates/bi-store/tests/**` المسموح، أذكره لأنه تعديل لتوقع موجود).

## تعديل اختبار موجود (بإذن العقد)

`tests/widgets.rs::unknown_chart_type_does_not_pass` كان يتحقق أن `INSERT` بنوع `'donut'` يفشل في القاعدة. العقد يُخرج قائمة الأنواع من `CHECK` ويجعلها في `enum ChartType` وحده، فلم يعد ذلك الفحص ممكناً. أبقيت نية الاختبار (نوع مجهول لا يمرّ) ونقلتها إلى القراءة: رفض `serde`، ورفض `sqlx::Type`، وفشل `widgets::get` و`widgets::list` على صف مكتوب بنوع مجهول. لم يُحذف اختبار ولا `#[ignore]`.

## الافتراضات والأسئلة المفتوحة

1. **`position` في `PUT /admin/tabs/:id` أكبر من آخر مكان:** يُعامل كالنهاية (لا خطأ). سالب: `422` عند فك JSON (`usize`). العقد لا يذكر الحالة.
2. **ترقيم التبويبات بعد الحذف:** يُعاد الترقيم من 0 دون فجوات (العقد لا يقول). هكذا يبقى "ترتيب 0 إلى n-1" صحيحاً دائماً.
3. **ما يرده `POST .../tabs` للوحة بلا تبويبات:** التبويب `name` (الثاني، `position` 1) لا `first_name`. العقد يقول "التبويب الجديد".
4. **تكرار الاسم داخل الزوج الأول** (`name` = `first_name`): `409 conflict` والمعاملة تتراجع.
5. **اسم التبويب:** لا يُقصّ عند الحفظ. الطول (حتى 60 حرفاً) يُحسب بعد حذف المسافات من الطرفين فقط (لا تبويبات ولا أسطر جديدة)، كما يحسبه `CHECK` في SQLite، لئلا يمرّ الخادم اسماً ترفضه القاعدة بـ`500`.
6. **`body` من مسافات فقط:** مقبول إن كان طوله ضمن الحد، لأن العقد يقول "من 1 إلى 5000 حرف" ولا يقول "غير فارغ" (`not_blank`). العنوان لا يرفض غير `\n`، كما يفعل `CHECK`.
7. **تكرار عمود في `lines`** (`["rate","rate"]`): أرفضه (`422`) قياساً على `money`، والعقد لا يذكره صراحة. "ليست كل `y`" تُحسب على المجموعة بلا ترتيب.
8. **التحقق من تبويب البطاقة غير ذري:** `tabs::check_card_tab` يقرأ ثم يكتب `widgets::create/update` في استدعاءين. لا متغير في `StoreError` يحمل "مخالفة قاعدة" دون تعديل `error.rs`، وتغيير توقيع `widgets::create` يلمس مستدعين كثيرين، منهم أداة النقل. النافذة: إنشاء تبويبين على لوحة بالتزامن مع حفظ بطاقة عليها من مدير آخر. أرى أنها مقبولة (مدير واحد عملياً)، وإن أردتَ ذريتها فتحتاج مساراً يضيف متغيراً إلى `StoreError`.
9. **`visual_config` بلا `kpi_mode` أو `better` عند القراءة:** الخادم لا يملأ الافتراضي ("single" و"up")؛ الحقلان يغيبان من الرد حتى يُحفظا. القارئ (الواجهة) يطبّق الافتراض. هكذا يرجع الرد كما حُفظ تماماً (اختبار `create_update_and_delete_a_widget` الموجود يقارن الرد بالطلب حرفياً).
10. **`PUT /admin/widgets/:id` تعديل كامل:** بطاقة في لوحة بتبويبات يلزم أن يحمل جسمها `tab_id` دائماً، وإلا `422`. على `web-tabs` أن يرسله في كل `PUT` (تغيير الترتيب والعرض والارتفاع والمحرر)، كما نبّه تقرير `multi-project-store` على `project_id`.
11. **الذاكرة على macOS:** رقم `just mem` على macOS اتجاه وليس حداً رسمياً (الحد الرسمي على Linux بهدوء 60 ثانية، وقاعدة MySQL مع `scripts/mem-seed.sql` غير مفعّلة هنا فالقياس على `/health` وحده).

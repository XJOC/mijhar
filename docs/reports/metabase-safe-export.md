# تقرير الإغلاق: metabase-safe-export

* **الفرع:** `track/metabase-safe-export`.
* **الـcommits:**
  * `fc27f64` feat(scripts): filter the Metabase export through a jq allowlist
  * `65f7910` feat(scripts): export Metabase with a browser session instead of an API key
  * `987e759` docs(deploy): explain the Metabase export with a browser session
* **الاختبار الفاشل أولاً:** في الشريحة 1 فشل الاختباران الجديدان لأن `metabase-export.jq` غير موجود، وفي الشريحة 2 فشل اختبارا السكربت لأن السكربت القديم لا يعرف `METABASE_SESSION`. نجحت كلها بعد الكود.
* **حدود المسار:** كل ملف معدَّل في القائمة المسموحة. لا مكتبة جديدة ولا Python، و`Cargo.toml` و`Cargo.lock` لم يتغيرا. كود الأداتين و`frontend/` لم يُلمسا.

## الملفات
* `scripts/metabase-export.jq` (جديد): قائمة السماح، مكتوبة من هياكل `serde` في `metabase_risk/analysis.rs` و`metabase-import/src/export.rs`. المفتاح يُبقى إن وُجد ولا يُضاف `null` مكانه، لأن الأداتين تقبلان الحقل الغائب وترفضان `null` في بعضه. شكل غير متوقع (مصفوفة مكان كائن مثلاً) يوقف التصدير بدل حفظه كاملاً، ورسالة الخطأ تذكر النوع لا القيمة.
* `scripts/metabase-export.sh`: `METABASE_SESSION` في الترويسة `X-Metabase-Session`، و`METABASE_API_KEY` كما كان. غيابهما معاً (أو فراغهما) خطأ يسمّي الاثنين قبل أي كتابة على القرص. كل رد يمر من `curl` إلى `jq` في أنبوب، والناتج المرشح يُكتب في الملف بعد نجاح `jq` فقط. أضيف `set +x`: التعليق القديم كان يقول إن السر لا يظهر في الـtrace، وهذا لم يكن صحيحاً مع `bash -x`. جرّبته يدوياً بـ`bash -x`: السر لا يظهر ولا مرة.
* `crates/bi-engine/tests/metabase_risk.rs`: اختبار جديد يرشّح التصدير المصنوع ويتأكد أن الحقول الحساسة كانت فيه وزالت كلها، وأن نص تقرير القياس واحد قبل الترشيح وبعده.
* `crates/bi-engine/tests/fixtures/metabase-export/` (`cards.json` و`dashboards/1.json` و`dashboards/2.json`): حقول حساسة مصطنعة: `result_metadata` بـ`fingerprint`، و`creator` و`last-edit-info` ببريد، وقيمة افتراضية لمتغير، وبطاقة مضمّنة في اللوحة بالشكلين `dashcards` و`ordered_cards`.
* `tools/metabase-import/tests/import.rs`: اختبار جديد يرشّح التصدير المصنوع، ثم يشغّل `--apply` على الأصلي والمرشح في قاعدتين: التقرير المطبوع واحد، وما كُتب واحد (اللوحة وفلاترها وبطاقاتها الأربع). قائمة ملفات التصدير صارت ثابتاً واحداً يستعمله `copy_export` أيضاً.
* `tools/metabase-import/tests/export_script.rs` (جديد): اختباران للسكربت بلا شبكة، على نسخة منه في مجلد مؤقت حتى لا يمس `target/metabase-export` الحقيقي: (1) بلا المتغيرين أو بقيمتين فارغتين يخرج بخطأ يسمّي الاثنين ولا ينشئ `target/`. (2) بـ`METABASE_SESSION` و`METABASE_URL=file://...` (مجلد يقوم مقام Metabase) يحفظ الأسئلة والمجموعات مرشحة، ولا يظهر السر في المخرجات.
* `tools/metabase-import/tests/fixtures/export/` (`cards.json` و`dashboards/1.json` و`dashboards/2.json`): الحقول الحساسة نفسها، ومعها `column_settings` في إعدادات الرسم وقيمة افتراضية لفلتر اللوحة.
* `docs/deploy/metabase.md` (جديد): خطوات المالك: الكوكي من Chrome، والأوامر بـ`read -rs`، وما يُحفظ وما لا يُحفظ، وأن المجلد يبقى على الجهاز، وأن تقرير القياس أعداد ونسب فقط.

## ما يُحفظ الآن
* `cards.json`: `id` و`name` و`display` و`database_id` و`collection_id` و`collection.name`، و`dataset_query` (`type` و`database` و`native.query` و`stages[].lib/type` و`stages[].native`، والمتغيرات بـ`type` و`display-name` فقط)، وخمسة مفاتيح من `visualization_settings` (`graph.dimensions` و`graph.metrics` و`pie.dimension` و`pie.metric` و`scalar.field`).
* `dashboards/<id>.json`: `id` و`name` و`description` و`collection_id` و`collection.name`، والفلاتر (`id` و`name`)، والبطاقات (`card_id` و`card` مرشحة كالأسئلة، والمكان والحجم بالاسمين، و`dashboard_tab_id`، و`parameter_mappings` بـ`parameter_id` و`target`)، والتبويبات (`id` و`position`).
* `collections.json`: `id` و`name`.
* `dashboards.json`: `id` فقط. الأداتان لا تقرآنه، والسكربت يأخذ منه أرقام اللوحات.

## الفحوص (البند د)
شُغّل `just check` كاملاً في الـworktree بعد `git merge main`، وبنى في المجلد المشترك `../target` بعد `cargo clean -p bi-engine -p bi-store -p bi-server -p metabase-import`، و`npm ci` قبله مرة واحدة:

| الفحص | النتيجة |
|---|---|
| `scripts/check-rules.sh` والاختبار الذاتي | نجح |
| `cargo fmt --all -- --check` | نجح |
| `cargo clippy --workspace --all-targets -- -D warnings` | نجح |
| `cargo test --workspace` | نجح، ومعه 4 اختبارات جديدة: 1 في `metabase_risk.rs`، و1 في `import.rs`، و2 في `export_script.rs` |
| `npm run typecheck` و`lint` و`test` و`build` | نجحت (311 اختباراً في الواجهة) |
| `shellcheck scripts/metabase-export.sh` | **لم يُشغَّل**: غير مثبت على الجهاز |
| `just mem` | **لم يُشغَّل**: المسار لا يمس مسار الاستعلام |

## لم يُجرَّب على Metabase حقيقي
لم أتصل بأي Metabase ولم أستعمل أي سر. الاختبار كله على التصدير المصنوع يدوياً، و`file://` بدل الخادم.

**نسخة Metabase:** لا نسخة بعينها. أسماء الحقول مأخوذة من هياكل `serde` في الأداتين كما هي اليوم، وهي مبنية على شكل الـAPI منذ 0.46 (شبكة 24 عموداً، و`dashcards` منذ 0.47 و`ordered_cards` قبلها)، وعلى شكل MBQL 5 (`stages`) في الإصدارات الأحدث. اسم الترويسة `X-Metabase-Session` واسم الكوكي `metabase.SESSION` من قرار المدير في ملف المسار، ولم أتحقق منهما على خادم.

## الافتراضات
1. **إن وُجد المتغيران معاً استُعمل المفتاح**، لأنه لا ينتهي كالجلسة. ملف المسار لم يحدد.
2. **اختبار الشريحة 2 في `tools/metabase-import/tests/export_script.rs`.** ملف المسار يقول إن ملفات الاختبار المسموحة "لاختبار الترشيح فقط"، لكن الشريحة 2 تطلب اختباراً، و`just check` لا يشغّل اختباراً خارج crate. السكربت يغذّي أداة النقل، فوضعته معها.
3. **اختبار `bi-engine` يكتب في `CARGO_TARGET_TMPDIR`** لا عبر `tempfile`، لأن `bi-engine` بلا `tempfile` في dev-dependencies، و`Cargo.toml` الخاص به خارج حدود المسار. المجلد باسم رقم العملية، ويُحذف حين ينتهي الاختبار ولو فشل.
4. **الاختبارات الجديدة تحتاج `jq` و`bash` و`curl`** على الجهاز الذي يشغّل `cargo test`. موجودة على macOS في `/usr/bin`، وعلى Linux يلزم تثبيت `jq`. لا صورة Docker تشغّل `cargo test` اليوم.
5. **الفلتر يستعمل ميزات jq 1.6** (`IN` و`with_entries` و`map_values`)، وجُرّب على 1.7.1 فقط.

## أسئلة مفتوحة
1. **لا شيء يربط القائمة بهياكل `serde` آلياً.** إن قرأت إحدى الأداتين حقلاً جديداً ولم يُضف إلى `metabase-export.jq`، فالتصدير يحذفه بصمت، والاختباران يكشفان ذلك فقط إن كان الحقل في التصدير المصنوع. اقتراح لمسار يملك كود الأداتين: سطر في `export.rs` و`analysis.rs` يشير إلى ملف jq.
2. **نصوص كتبها الناس تبقى محفوظة لأن الأداتين تحتاجانها:** نص SQL، وأسماء الأسئلة واللوحات والمجموعات، ووصف اللوحة، وعناوين المتغيرات. الوثيقة تقول إن المجلد يبقى على الجهاز لهذا السبب.

## القرص
البناء كان في المجلد المشترك `../target`، فلا `target/` خاص بالمسار يُحذف. لا حاويات Docker ولا خادم شُغّل. الـworktree يحذفه المدير بعد المراجعة.

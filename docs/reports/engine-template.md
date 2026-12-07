# تقرير الإغلاق: engine-template

* **الفرع:** `track/engine-template`، ودُمج في `main` (`0c76588`).
* **الـcommits:**
  * `addbd9a` feat(engine/error)
  * `77c7a58` feat(engine/template)
  * `b336141` feat(engine/risk)
* **حدود المسار:** لم يُعدَّل أي ملف خارج المسموح في `docs/tracks/engine-template.md`.

## الملفات

* `Cargo.toml`: سطر جديد واحد هو `sqlparser 0.64` بميزة `std` فقط. هذه الميزة تُبقي حد التداخل (50) بلا مكتبتي `recursive` و`stacker`.
* `Cargo.lock`: تغيّر تبعاً للسطر السابق.
* `crates/bi-engine/Cargo.toml`: `thiserror` في التبعيات، و`serde` و`serde_json` و`sqlparser` للتطوير فقط، لأن المثال وحده يستعملها الآن.
* `crates/bi-engine/src/lib.rs`: يعرّف الوحدتين `error` و`template`.
* `crates/bi-engine/src/error.rs`: `EngineError` فيه 9 أخطاء للقالب، ولكل منها `code()` ثابت.
* `crates/bi-engine/src/template.rs`: المحلل النصي اليدوي، ومعه 24 اختباراً تغطي كل الحالات الإلزامية في ملف المسار. كوده بلا الاختبارات نحو 260 سطراً، وأطول دالة 56 سطراً.
* `crates/bi-engine/examples/metabase_risk/main.rs` و`analysis.rs`: أداة التقرير. التحليل في ملف مستقل حتى يستعمله الاختبار دون تكرار.
* `crates/bi-engine/tests/metabase_risk.rs` ومعه `tests/fixtures/metabase-export/`: اختبار واحد على تصدير مصنوع يدوياً. فيه 7 أسئلة ولوحتان، وتنسيق اللوحات قديم وجديد.
* `scripts/metabase-export.sh`: يصل المفتاح إلى curl عبر stdin، فلا يظهر في قائمة العمليات ولا في المخرجات. جُرّب على خادم وهمي محلي: ينجح بالمفتاح الصحيح، ويتوقف بخطأ 401 بمفتاح خاطئ، ويتوقف مبكراً إن غاب متغير البيئة.

## الفحوص (البند د)

شُغّلت كلها عبر `just check` في الـworktree قبل الدمج، وكانت النتيجة exit 0.

* `cargo fmt --all -- --check`: نجح.
* `cargo clippy --workspace --all-targets -- -D warnings`: نجح.
* `cargo test --workspace`: نجح، 30 اختباراً.
* `npm run typecheck` و`npm run lint` و`npm run build`: نجحت كلها.
* `just mem`: **لم يُشغَّل**. القالب جزء من مسار الاستعلام، لكن `bi-server` لا يستدعي `bi-engine` بعد، فلا شيء يقيسه الآن. الأفضل تشغيله في المرحلة 3 حين يُربط المحرك بالخادم.

## الافتراضات

1. أُضيف خطأ `template_not_multiple` غير المذكور في ملف المسار: متغير مفرد وصلته أكثر من قيمة يُرفض بدل أخذ أولها بصمت.
2. القيمة النصية الفارغة `""` تُعامَل كغياب القيمة، لأن هذا ما يرسله فلتر لم يلمسه المستخدم.
3. `--` يُعامَل كتعليق فقط إن تبعته مسافة، كما يفعل MySQL. لذلك يبقى `5--{{n}}` عملية حسابية ويُستبدل متغيره.
4. الأرقام تُحفظ `i64` أولاً حتى تبقى معرّفات BIGINT دقيقة، ثم `f64` لغيرها. التاريخ بصيغة `YYYY-MM-DD` صارمة ويُتحقق من صحة اليوم في التقويم.

## الأسئلة المفتوحة

1. أسئلة Field Filters والـsnippets (`{{snippet: x}}`) والإشارة إلى أسئلة أخرى (`{{#12}}`) تُحسب كلها تحت رمز `template_undefined_variable`. لذلك يُقرأ حد 5% من سطر `sql_unsupported` وحده، لا من مجموع الرفض.
2. متغير داخل سلسلة نصية، مثل `LIKE '%{{x}}%'`، يبقى بلا استبدال ولا يُرفض، فيعمل السؤال بنتيجة خاطئة دون أي خطأ. الأداة لا تعدّ هذه الحالة. هل نضيف عدّاً لها قبل القرار؟
3. الأداة تقرأ شكل `dataset_query` القديم (`type: native`) فقط. إن ظهر في التقرير رقم `unrecognized` أكبر من صفر، فنسخة Metabase تستعمل شكلاً أحدث ويلزم دعمه.

## تشغيل القياس على Metabase الحقيقي

```bash
export METABASE_URL=https://your-metabase
read -s METABASE_API_KEY && export METABASE_API_KEY
scripts/metabase-export.sh
cargo run -p bi-engine --example metabase_risk -- target/metabase-export
```

`read -s` يُبقي المفتاح خارج سجل الأوامر (history).

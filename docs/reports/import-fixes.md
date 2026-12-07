# تقرير الإغلاق: import-fixes

* **الفرع:** `track/import-fixes`.
* **الـcommits:**
  * `b7a66f5` feat(bi-store): write a dashboard and its widgets in one transaction
  * `5917d57` feat(metabase-import): name folders from the exported collection list
  * `ff362c8` feat(metabase-import): explain a variable inside quotes in the report
* **حدود المسار:** لم يُعدَّل ملف خارج المسموح. لا مكتبة جديدة، و`Cargo.lock` لم يتغير.
* كل شريحة بدأت باختبار فاشل (فشل الترجمة لأن الدالة أو الحقل أو الحالة غير موجودة)، ثم الكود.

## الملفات

* `crates/bi-store/src/repos/dashboards.rs`: دالة جديدة `create_with_widgets` تكتب اللوحة وبطاقاتها في معاملة واحدة. إدراج اللوحة نُقل إلى دالة خاصة `insert` يستعملها `create` والدالة الجديدة، وسلوك `create` لم يتغير.
* `crates/bi-store/src/repos/projects.rs`: دالة جديدة `get_by_slug`، و`NotFound` إن لم يوجد المشروع.
* `crates/bi-store/tests/dashboards.rs`: 3 اختبارات: بطاقة ثالثة فاشلة لا تترك لوحة ولا بطاقة، والكتابة معاً تطابق الكتابة واحدة واحدة، وأخطاء `create` (`Conflict` و`NotFound`) باقية كما هي.
* `crates/bi-store/tests/projects_folders.rs`: اختبار `get_by_slug`: الموجود، وغير الموجود.
* `tools/metabase-import/src/store.rs`: `get_by_slug` بدل البحث في `projects::list`، و`create_with_widgets` بدل "أنشئ ثم احذف عند الفشل".
* `scripts/metabase-export.sh`: يحفظ `/api/collection` في `collections.json`، ويذكر عدد المجموعات في سطره الأخير.
* `tools/metabase-import/src/export.rs`: يقرأ `collections.json` إن وُجد إلى `Export::collections`، وإلا تبقى فارغة. مدخل الجذر (`"id": "root"`) يُتجاهل.
* `tools/metabase-import/src/plan.rs`: اسم المجلد من `collections.json` أولاً، ثم الطريقة القديمة (اسم المجموعة في اللوحة، ثم في أي بطاقة منها، ثم `Metabase <id>`).
* `tools/metabase-import/src/classify.rs`: حالة جديدة `Skip::VariableInString` بدل `Rejected("template_variable_in_string")`.
* `tools/metabase-import/src/report.rs`: سبب عربي لهذه الحالة مع طريقة الإصلاح (`CONCAT('%', {{x}}, '%')`).
* `tools/metabase-import/tests/import.rs`: اختبار تكامل جديد: نسخة من التصدير فيها `collections.json` تعطي المجلد «Sales team» بدل «Sales». الاختبارات القديمة تبقى على التصدير بلا هذا الملف.
* `tools/metabase-import/tests/fixtures/cards/variable_in_string.json`: بطاقة فيها `LIKE '%{{x}}%'`.

## الفحوص (البند د)

شُغّل `just check` كاملاً في الـworktree بعد `git merge main` (على `6f11da8`):

| الفحص | النتيجة |
|---|---|
| `scripts/check-rules.sh` والاختبار الذاتي | نجح |
| `cargo fmt --all -- --check` | نجح |
| `cargo clippy --workspace --all-targets -- -D warnings` | نجح |
| `cargo test --workspace` | نجح: 349 اختباراً بلا فشل. منها في `bi-store`: `dashboards` 9 (3 جديدة) و`projects_folders` 8 (1 جديد). وفي `metabase-import`: 36 وحدة (3 جديدة) و5 تكامل (1 جديد) |
| `npm run typecheck` و`npm run lint` | نجحا |
| `npm run test` | نجح (95) |
| `npm run build` | نجح |
| دمج `main` الثاني (تقدّم أثناء كتابة التقرير بملفات `docs/tracks/` فقط) | أُعيد `just check` كاملاً على `fa98487` فنجح بالأرقام نفسها |
| دمج `main` الثالث (دُمج `web-editor` أثناء ذلك) | فشل `npm run typecheck` أولاً لأن `node_modules` في الـworktree أقدم من حزم CodeMirror التي أضافها `web-editor`. بعد `npm ci` أُعيد `just check` كاملاً على `238de05` فنجح: 349 اختبار Rust، و127 اختبار واجهة |

* `just mem`: **لم يُشغَّل**. المسار لا يمس مسار الاستعلام: `bi-server` و`bi-engine` لم يتغيرا، والدالتان الجديدتان في `bi-store` لا يستعملهما غير الأداة.
* `scripts/metabase-export.sh` جُرّب يدوياً على خادم وهمي محلي (Python) يرد بملفات الـfixture: حفظ `collections.json` وطبع `saved 9 cards, 2 dashboards and 2 collections`. **لم يُجرَّب على Metabase حقيقي.**

## التشغيل على تصدير حقيقي

```bash
export METABASE_URL=https://your-metabase
read -s METABASE_API_KEY && export METABASE_API_KEY
scripts/metabase-export.sh

# تجربة بلا كتابة: تطبع التقرير وتحفظه
cargo run --release -p metabase-import -- \
  --export target/metabase-export --db /path/to/mijhar.db \
  --map 2=shop --map 3=crm --report target/metabase-import.md

# الكتابة بعد مراجعة التقرير
cargo run --release -p metabase-import -- \
  --export target/metabase-export --db /path/to/mijhar.db \
  --map 2=shop --map 3=crm --report target/metabase-import.md --apply
```

أرقام `--map` هي أرقام قواعد Metabase؛ بطاقة قاعدتها بلا `--map` تظهر في التقرير برقم قاعدتها. تصدير قديم بلا `collections.json` يعمل كما كان. الأفضل إيقاف `mijhar` أثناء `--apply`.

## الافتراضات

1. **إدراج البطاقة مكرر في `dashboards.rs`.** `widgets::create` يأخذ الـpool فلا يدخل المعاملة، و`widgets.rs` خارج حدود المسار. السطر نفسه (الأعمدة والقيم) صار في مكانين، وتعليق فوقه يطلب إبقاءهما متطابقين، واختبار "الكتابة معاً تطابق الكتابة واحدة واحدة" يكشف أي اختلاف. **اقتراح لمسار لاحق:** يجعل `widgets::create` يقبل executor (كما صار `insert` في اللوحات)، فتستعمله `create_with_widgets` ويزول التكرار.
2. **المجلد خارج المعاملة.** يُنشأ قبل اللوحة، فإن فشلت اللوحة يبقى مجلد فارغ، والتشغيل التالي يعيد استعماله بالاسم ولا ينشئ غيره.
3. **فشل لوحة يوقف التشغيل.** اللوحات التي كُتبت قبلها تبقى كاملة، والتشغيل التالي يتخطاها بالعنوان، كما كان قبل المسار.
4. **مجموعة غائبة عن `collections.json`** (مؤرشفة مثلاً، لأن `/api/collection` لا يعيد المؤرشف افتراضياً) تأخذ اسمها بالطريقة القديمة.
5. **تغيير اسم المجلد يغيّر التكرار.** التكرار يُعرف بالعنوان والمجلد والمشروع. من نقل بتصدير قديم ثم أعاد النقل بتصدير جديد، واسم المجموعة في `collections.json` يختلف عما أُخذ قبل (مثل «Metabase 8» صار «Ops»)، سيحصل على لوحة ثانية في مجلد جديد. على تصدير الأسماء نفسها لا شيء يتغير.

## خارج المسار (لم يُبنَ)

القيم الافتراضية للمتغيرات (`default`) والقوائم الثابتة (`values_source`) ما زالت لا تُنقل. تحتاج حقلاً في `DashboardFilter` وتغييراً في مخطط SQLite.

## الأسئلة المفتوحة

1. شرط قبول المرحلة 7 ("كل لوحة منقولة تعرض الأرقام نفسها") ما زال يحتاج تشغيلاً يدوياً على تصدير حقيقي وقواعدنا. الاختبارات هنا تثبت البنية فقط.
2. لم أحذف الـworktree ولا `target/`، وتركتهما للمدير بعد مراجعة `main`.

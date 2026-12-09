# تقرير المسار db-import

الهدف: أداة النقل تنشئ المشاريع من قائمة قواعد Metabase بلا كلمات مرور (الخطة 2.22). `--map` صار اختيارياً ويسبق دائماً.

## ما تغيّر ملفاً ملفاً

* `scripts/metabase-export.jq`: نوع `databases` ينتقي كل حقل باسمه (`id` و`name` و`engine` و`host` و`port` و`dbname` و`user`) ويحوّل `ssl` و`tunnel` إلى `true` أو `false` وحدهما. لا ينسخ `details`، فلا كلمة مرور ولا مفاتيح نفق ولا شهادات SSL. يقبل `{data: [...]}` والمصفوفة، وغير ذلك يوقف التصدير.
* `scripts/metabase-export.sh`: `save database databases "$out/databases.json"`، وسطر العدد الأخير يضيف `plus N databases`.
* `tools/metabase-import/src/export.rs`: النوع `Database` بـ`deny_unknown_fields`، وقراءة `databases.json` اختيارية (غيابه ليس خطأ)، ووجود حقل زائد فيه مثل `password` يفشل القراءة.
* `tools/metabase-import/src/projects.rs` (جديد): `resolve` يقرر لكل قاعدة بلا `--map` فيها سؤال: مشروع موجود يطابقها، أو مشروع جديد بمعرّف مؤقت سالب، أو رفض بسببه. `Resolved` يحمل النتيجة، وبه `targets` و`mark_used`.
* `tools/metabase-import/src/projects/connection.rs` (جديد): فحص حقول الاتصال بحدود الشاشة، والمطابقة، وبناء `slug` (`slugify` و`unique`).
* `tools/metabase-import/src/plan.rs`: حقلان في `Plan`: `moved_into` (مشاريع انتقل إليها سؤال، ولو كانت لوحتها موجودة) و`projects` (قرار المشاريع).
* `tools/metabase-import/src/store.rs`: `create_projects` يكتب المشاريع الجديدة المستعملة بـ`projects::create` (حقول الاتصال وكلمة غائبة) ويعيّن لكل منها معرّفها الحقيقي.
* `tools/metabase-import/src/main.rs`: `projects::list` مرة واحدة، ثم التخطيط، ومع `--apply` تُكتب المشاريع ثم يُعاد التخطيط بالمعرّفات الحقيقية قبل كتابة اللوحات (دالة `import`).
* `tools/metabase-import/src/report.rs` و`src/report/projects.rs` (جديد): قسم «المشاريع»: الجديدة والمستعملة والمرفوضة بسببها، وتنبيه النفق، وسطر كلمة المرور، وملاحظة التصدير القديم.
* `tools/metabase-import/src/tags.rs`: `databases: None` في مُنشئ اختبار.
* `tools/metabase-import/tests/export_script.rs`: اختبار الأمان وصنوفه (انظر أدناه)، و`fake_metabase` يكتب `api/database`.
* `tools/metabase-import/tests/projects.rs` (جديد): ستة اختبارات تكامل على SQLite مؤقت.
* `tools/metabase-import/tests/fixtures/databases/**` (جديد): تصدير فيه ست قواعد (Shop وCRM بنفق وReports على postgres وWarehouse بـ`--map` وIdle بلا سؤال وBroken بلا host).
* `docs/deploy/metabase.md`: فقرة «المشاريع من قائمة القواعد» فقط.
* `docs/reports/db-import.md`: هذا الملف.

## نتائج الفحوص (من الـworktree بعد دمج `main`)

* اختبار الأمان `database_passwords_tunnel_keys_and_ssl_secrets_never_reach_the_export`: نجح. يمرّر `password` و`tunnel-pass` و`tunnel-private-key` و`ssl-key-value` و`ssl-client-key-value` و`ssl-root-cert-value` و`additional-options` بقيم مميزة، ويثبت أن لا مفتاحاً ولا قيمة منها في أي ملف محفوظ ولا في stdout ولا stderr، وأن `ssl` و`tunnel` منطقيان (قيمة من نوع آخر تصير `false`).
* `check-rules.sh --self-test` و`check-rules.sh`: نجحا.
* `cargo fmt --all -- --check`: نجح.
* `cargo clippy --workspace --all-targets -- -D warnings`: نجح بلا تحذيرات.
* `cargo test --workspace`: 982 اختباراً نجحت، لا فاشل ولا مُتجاهَل. منها في `metabase-import`: 277 وحدة، و11 في `export_script`، و6 في `projects`.
* `npm run typecheck` و`npm run lint` و`npm run test` (131 ملفاً، 1179 اختباراً) و`npm run build`: نجحت. لم تتغير الواجهة؛ شُغّلت لأن `just check` يشملها.
* `just mem`: لم يُشغَّل، لأن المسار لا يمس مسار الاستعلام في الخادم.
* اختبارات `live-db` (MySQL حقيقي): لم تُشغَّل، لا شبكة.

## قرارات وافتراضات

* **ما معنى «فيها سؤال يُنقل»:** سؤال انتقل إلى مشروع القاعدة في الخطة (`Plan.moved_into`)، سواء كُتبت لوحته أو وُجدت من قبل. فمشروع أنشأته الأداة يظهر في «مستعملة» عند إعادة النقل ولو تخطّت كل اللوحات. قاعدة لا يقرأها أي سؤال لا تُذكر أبداً، مرفوضة كانت أو لا.
* **الرفض يُذكر فقط** للقواعد التي تقرؤها بطاقة (بصرف النظر عن لوحتها).
* **مشروعان بالاتصال نفسه:** قاعدتان في Metabase لهما العنوان والمنفذ و`db_name` نفسها (بلا حساسية لحالة العنوان) تشتركان في مشروع جديد واحد، فلا يُنشأ مشروعان متطابقان. `tunnel` عندهما: يكفي أن تكون إحداهما كذلك للتنبيه.
* **المطابقة:** `kind = mysql` وعنوان ومنفذ و`db_name` متطابقة. المستخدم لا يدخل في المطابقة، لأن المدير قد يكون اختار غيره. إن تطابق أكثر من مشروع يؤخذ الأول بترتيب `projects::list` (الاسم ثم المعرّف).
* **المحرك:** `mysql` وحده يُنشأ له مشروع (Metabase يسمي MariaDB أيضاً `mysql`). `postgres` رفض بسبب خاص، وغيره رفض بسبب المحرك.
* **حدود الحقول** من العقد (القسم 8): `host` من 1 إلى 255 حرفاً بلا مسافات، و`port` من 1 إلى 65535، و`user` من 1 إلى 80، و`dbname` غير فارغ. مخالفة تُرفض باسم الحقل. اسم المشروع غير فارغ دائماً لأنه يرجع إلى `dbname`.
* **`slug`:** أحرف ASCII صغيرة وأرقام، وكل فاصل `-` واحد، ويُقتطع الطرفان. فارغ: `db-<رقم القاعدة>`. المكرر يقارَن بكل `slug` موجود (حتى مشاريع `env_url_key`) وبما خُطّط في التشغيل نفسه.
* **ثوابت الحدود** (3 و5000 و8388608 و10000) مكتوبة في `projects.rs` لأن `projects::create` يطلبها صراحة، وفي `projects.rs` اختبار يقارنها بقيم أعمدة الجدول الافتراضية فلا تنفصل عنها.
* **التخطيط مرتان مع `--apply`:** الأول بمعرّفات مؤقتة سالبة يحدد المشاريع المستعملة، والثاني بالمعرّفات الحقيقية. اخترته على استبدال المعرّفات داخل الخطة لأن المعرّف يدخل أيضاً في فلاتر اللوحات ومصادر قيمها. مشروع غير مستعمل لا يُكتب ويبقى بمعرّفه المؤقت في الخطة الثانية، فلا تتغير أسباب تخطّي بطاقاته بين التجربة والكتابة.
* **الحقل `ssl`** يُقرأ ولا يُستعمل (`_ssl: IgnoredAny`): مطلوب لـ`deny_unknown_fields` فقط، فاتصال مِجهَر يبقى على افتراض `sqlx`.
* **صيغة سطر العدد:** `saved ..., N fields and M tables, plus D databases, to <path>`. أبقيت بداية السطر كما كانت حتى لا تنكسر اختبارات تتحقق منها.
* **`SECRET_KEY` و`db_password_enc`:** لا يردان في كود الأداة (بحث نصي في `src/`)، والمشروع الجديد بلا كلمة (`db_password_enc` فارغ، والاختبار يتحقق).

## أسئلة مفتوحة

* لا مشكلة في العقد منعت أي جزء. نقطة واحدة تحتاج قراراً من المالك إن أراد غير ما فعلت: العقد لا يحدد ما يُفعل بقاعدتين لهما الاتصال نفسه (فعلت مشروعاً واحداً مشتركاً).
* حجم `src/projects.rs` نحو 500 سطر بسبب اختباراته (الكود نحو 190 سطراً)، وقد يُنقل الاختبار إلى ملف منفصل إن رأى المدير ذلك.
* لم يُجرَّب السكربت على Metabase حقيقي (ممنوع)، فشكل رد `GET /api/database` الحقيقي (`details` وأسماء مفاتيحها) مبني على توثيق Metabase وعلى fixture. أول تصدير حقيقي سيؤكد أن `dbname` و`tunnel-enabled` هما الاسمان في إصدار المالك.

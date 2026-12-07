# تقرير الإغلاق: metabase-import

* **الفرع:** `track/metabase-import`.
* **الحالة: لم يُدمج في `main`.** `main` نفسه يفشل في `npm run typecheck` (التفاصيل في قسم "سبب عدم الدمج"). القاعدة تمنع الدمج و`just check` فاشل، والخلل في ملف خارج حدود المسار.
* **الـcommits:**
  * `6c44393` feat(metabase-import): read Metabase exports and classify cards
  * `d7f6697` feat(metabase-import): convert cards, filters and grid positions
  * `45bbd7b` feat(metabase-import): plan dashboards with folders, order and duplicates
  * `bcd8eb5` feat(metabase-import): write with --apply and print the Arabic report
* **حدود المسار:** لم يُعدَّل ملف خارج المسموح. `scripts/check-rules.sh` لم يُعدَّل: التقرير يُكتب إلى stdout عبر `io::Write` لا `println!`.

## سبب عدم الدمج

الـcommit `d8926d5` (مسار `web-errors`) يستورد `frontend/src/api/session.ts` في `queryClient.ts` و`LogoutButton.tsx`، لكن الملف نفسه لم يدخل git. هو موجود غير متتبَّع (untracked) في `../mijhar-wt/web-errors`، لذلك نجح الفحص هناك وفشل في كل مكان آخر:

```
src/api/queryClient.ts(4,28): error TS2307: Cannot find module './session'
src/features/auth/LogoutButton.tsx(5,28): error TS2307: Cannot find module '../../api/session'
```

**الإصلاح المقترح:** commit لذلك الملف في مسار إصلاح. بعده يكفي تشغيل خطوات الدمج في هذا المسار كما هي (`git merge main`، ثم `just check`، ثم `merge --ff-only`).

للتأكد من أن هذا المسار سليم، نسخت `session.ts` مؤقتاً إلى هذا الـworktree، وشغّلت `just check-web` فنجح، ثم حذفت النسخة. لم يُضف إلى أي commit.

## الملفات

* `Cargo.toml`: أضيف `tools/metabase-import` إلى `members` فقط.
* `Cargo.lock`: تغيّر تبعاً للـcrate الجديد، بلا مكتبة جديدة.
* `tools/metabase-import/Cargo.toml`: ملف تنفيذي يعتمد على `bi-store` و`bi-engine` بـ`path`، والباقي من الـworkspace.
* `src/main.rs`: خيارات `clap`، وruntime بخيط واحد (`current_thread`)، ورفض ملف SQLite غير موجود قبل فتحه.
* `src/export.rs`: هياكل `serde` لما يلزم فقط، بشكلي `dataset_query`: القديم (`native.query`) وMBQL 5 (`stages[0].native`). حد 64 MB لكل ملف.
* `src/classify.rs`: تصنيف البطاقة: سؤال بالواجهة، وField Filter، وsnippet، وإشارة إلى سؤال، ونوع متغير غير معروف (مثل `temporal-unit`)، وقاعدة غير مربوطة، ثم `template::render` بقيم تجريبية و`guard::check`.
* `src/convert.rs`: دوال صافية لنوع الرسم، و`VisualConfig` (من `graph.*` و`pie.*` و`scalar.field`)، والعرض، والترتيب (التبويب ثم الصف ثم العمود)، والفلاتر.
* `src/plan.rs`: يجمع ما سبق: مشروع كل لوحة ومجلدها، وتخطّي الموجود، والبطاقات التي بلا لوحة.
* `src/store.rs`: قراءة المشاريع والموجود من قبل، والكتابة مع `--apply`.
* `src/report.rs`: التقرير بالعربية، الأرقام أولاً ثم القوائم.
* `tests/import.rs`: 4 اختبارات تكامل تشغّل الملف التنفيذي المبني على قاعدة مؤقتة.
* `tests/fixtures/cards/*.json` (14 ملفاً) و`tests/fixtures/export/`: تصدير مصنوع يدوياً، بلا بيانات حقيقية.

أكبر ملف كود هو `plan.rs` بـ199 سطراً بلا الاختبارات. حد الدوال (60 سطراً) يفرضه clippy ونجح.

## الفحوص (البند د)

شُغّل `just check` في الـworktree بعد `git merge main` (كان محدَّثاً أصلاً):

| الفحص | النتيجة |
|---|---|
| `scripts/check-rules.sh` والاختبار الذاتي | نجح |
| `cargo fmt --all -- --check` | نجح |
| `cargo clippy --workspace --all-targets -- -D warnings` | نجح |
| `cargo test --workspace` | نجح. في هذا المسار 36 اختباراً (32 وحدة و4 تكامل) |
| `npm run typecheck` | **فشل** بسبب `session.ts` الناقص من `main` (أعلاه). نجح بعد نسخه مؤقتاً |
| `npm run lint` و`npm run build` | لم يُشغَّلا ضمن `just check` لأنه توقف عند typecheck. نجحا مع النسخة المؤقتة |

* `just mem`: **لم يُشغَّل**. الأداة لا تنفّذ استعلامات ولا تدخل `bi-server`، فلا تمس مسار الاستعلام.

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

رقم قاعدة Metabase يظهر في التقرير نفسه: بطاقة قاعدتها غير مربوطة تُذكر برقم قاعدتها. الأفضل إيقاف `mijhar` أثناء `--apply`، أو على الأقل ألا يعدّل أحد اللوحات في الوقت نفسه.

## الافتراضات

1. **متغير لا يملؤه فلتر في Metabase يصير فلتراً أيضاً**، ويُذكر في التقرير. بدونه تفشل البطاقة دائماً بـ`template_undefined_variable`، لأن القالب يرفض متغيراً غير معرّف حتى داخل `[[ ]]`.
2. **القيم الافتراضية للمتغيرات (`default`) لا تُنقل**، لأن `DashboardFilter` بلا حقل لها. متغير إلزامي له قيمة افتراضية في Metabase يعطي `template_missing_value` حتى يختار المستخدم قيمة.
3. **شبكة Metabase من 24 عموداً** (منذ الإصدار 0.46). في تصدير أقدم (18 عموداً) يخرج العرض أوسع قليلاً.
4. **اسم المجلد:** التصدير لا يحوي `/api/collection`، فالاسم من `collection` في اللوحة، أو من أي بطاقة في المجموعة نفسها، وإلا `Metabase <id>`. اللوحات في الجذر تذهب إلى مجلد `Metabase`.
5. **لوحة بطاقاتها من مشروعين لا تُنقل**، وتُذكر مع المشروعين. لوحة لا بطاقة فيها قابلة للنقل لا تُنقل أيضاً.
6. **التكرار:** يُعرف بالعنوان والمجلد والمشروع. لوحتان في Metabase بالعنوان نفسه والمجموعة نفسها تُنقل أولاهما فقط، في كل تشغيل.
7. **الفلاتر:** `multiple: false`، و`allowed_values` فارغة. القوائم الثابتة في Metabase لا تُنقل. فلتر Metabase يملأ متغيرين باسمين مختلفين يصير فلترين بالعنوان نفسه.
8. **عنوان البطاقة** هو اسم السؤال. العنوان الذي يُغيَّر داخل اللوحة نفسها في Metabase لا يُنقل.
9. **بطاقات النص والعناوين** في لوحات Metabase تُتجاهل بلا ذكر.
10. **التجربة بلا كتابة** تفتح القاعدة عبر `bi_store::db::open`، وهذا يطبّق أي migration معلّقة. على قاعدة `mijhar` محدَّثة لا يُكتب شيء. أما ملف غير موجود فيُرفض ولا يُنشأ.

## ما ينقص في `bi-store` (لمسار `server-admin`)

1. **لا معاملات (transactions):** إن فشلت بطاقة أثناء الكتابة، تحذف الأداة اللوحة التي أنشأتها (وبطاقاتها معها). لو كانت هناك دالة تكتب اللوحة وبطاقاتها في معاملة واحدة لكان أبسط وأسلم.
2. **لا `projects::get_by_slug`:** الأداة تقرأ `projects::list` وتبحث فيها، وهذا كافٍ لعدد مشاريع صغير.

## الأسئلة المفتوحة

1. هل نضيف `/api/collection` إلى `scripts/metabase-export.sh` حتى تُنقل أسماء المجموعات دائماً؟ الملف خارج حدود هذا المسار.
2. شرط قبول المرحلة 7 ("كل لوحة منقولة تعرض الأرقام نفسها") يحتاج تشغيلاً يدوياً على تصدير حقيقي وقواعدنا. الاختبارات هنا تثبت البنية فقط.
3. متغير داخل سلسلة نصية (`LIKE '%{{x}}%'`) لا يُكتشف، كما في تقرير `engine-template`.

الـworktree `../mijhar-wt/metabase-import` باقٍ لأن المسار لم يُدمج.

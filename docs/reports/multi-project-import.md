# تقرير الإغلاق: multi-project-import

* **الفرع:** `track/multi-project-import`.
* **الـcommits:**
  * `8379d3b` feat(metabase-import): move a dashboard with cards from several projects
  * `0e7c7e8` دمج `main` بعد وصول `multi-project-store` (بلا تعارض).
  * `628a8b6` feat(metabase-import): write each widget with its own project
  * commit هذا التقرير، ثم دمج `main` الأخير إن تقدّم.
* **حدود المسار:** كل ملف معدَّل في `tools/metabase-import/src/**` أو `tools/metabase-import/tests/**`، ومعها `docs/deploy/metabase.md` وهذا التقرير. `crates/` لم يُلمس. لا مكتبة جديدة، و`Cargo.toml` و`Cargo.lock` لم يتغيرا. لم يُفتح `target/metabase-export` ولا `target/metabase-import.md` ولا `target/trial.db`، ولم يُلمس أي خادم أو حاوية.

## الاختبار الفاشل أولاً

كُتبت الاختبارات قبل تعديل المنطق، بصيغة تُترجَم على الكود القديم (تتحقق من مشروع اللوحة وعناوين بطاقاتها والبطاقات المتروكة ونص التقرير وما كُتب في القاعدة)، وشُغّلت عليه بـ`cargo test -p metabase-import --no-fail-fast`:

* اختبارات الوحدة: `test result: FAILED. 94 passed; 4 failed`. الفاشلة:
  * `plan::project::tests::a_mixed_dashboard_moves_to_the_project_with_most_cards`: `assertion failed: out.skipped_dashboards.is_empty()` (اللوحة رُفضت بسبب «أكثر من مشروع»).
  * `plan::project::tests::a_tie_goes_to_the_lowest_metabase_database`: اللوحة غائبة من `out.dashboards`، فالفهرس `[0]` خارج الحدود.
  * `plan::project::tests::a_card_without_a_map_is_left_out_and_the_rest_moves`: `assertion failed: out.skipped_dashboards.is_empty()`.
  * `plan::tests::a_dashboard_without_movable_cards_is_skipped` (الاختبار القديم الذي كان يثبت الرفض، أُعيدت كتابته ليثبت النقل): `assertion left == right failed`.
* اختبار التكامل الجديد `tests/multi_project.rs`: `test result: FAILED. 0 passed; 2 failed`:
  * `a_dry_run_reports_mixed_dashboards_and_writes_nothing`: `missing "* لوحات جديدة: 2\n"`.
  * `apply_writes_a_mixed_dashboard_into_the_project_with_most_cards`: `assertion left == right failed` (لم يُكتب شيء).
* اختبارات التكامل القديمة (9) وسكربت التصدير (4) نجحت كما هي.

ما لا يُترجَم على الكود القديم أُضيف بعد ذلك ولم يُرَ يفشل: التحقق من `ProjectCards` (عدد البطاقات لكل مشروع)، واختبار مشروع واحد بقاعدتين في Metabase، واختبار سطور التقرير الجديدة في `report.rs`، والتحقق من `project_id` المكتوب لكل بطاقة (يحتاج حقل `multi-project-store`).

## الملفات

* `tools/metabase-import/src/plan/project.rs` (جديد): `choose` تختار مشروع اللوحة: الأكثر بطاقات قابلة للنقل، وعند التساوي الأصغر رقم قاعدة في Metabase (لا أول بطاقة ولا أصغر رقم مشروع في مِجهَر، حتى يُنقل التصدير نفسه بالطريقة نفسها في أي قاعدة). تعيد معها `ProjectCards` لكل مشروع، مشروع اللوحة أولاً. ومعها 4 اختبارات.
* `tools/metabase-import/src/plan/folder.rs` (جديد): `folder_name` واختباراها نُقلت من `plan.rs` كما هي، ليبقى الملف قرب حد الحجم.
* `tools/metabase-import/src/plan.rs`: حُذف السبب `DashboardSkip::SeveralProjects` و`single_target`، واستُعملت `project::choose`. حقل `projects` في `PlannedDashboard`. كشف «لوحة موجودة من قبل» والمجلدات الجديدة كما كانا، بمشروع اللوحة. الاختبار القديم للرفض صار `a_dashboard_without_movable_cards_is_skipped` ويثبت أن اللوحة المختلطة تُنقل.
* `tools/metabase-import/src/classify.rs`: حقل `database` في `NativeCard` (رقم قاعدة Metabase التي يقرؤها السؤال) لكسر التساوي.
* `tools/metabase-import/src/convert.rs`: `widget` تأخذ مشروع اللوحة وتملأ `WidgetInput.project_id` بمشروع البطاقة إن اختلف، وإلا `None`. واختبار جديد.
* `tools/metabase-import/src/report.rs`: سطر «لوحات مشتركة بين أكثر من مشروع: N» في `## الأرقام`، وتحت كل لوحة مشتركة «بطاقاتها من كل مشروع: shop 2، crm 1». حُذف نص سبب الرفض القديم. واختبار جديد.
* `tools/metabase-import/src/dashboard_filters.rs`: الحقل `database` في بناء `NativeCard` داخل الاختبارات فقط.
* `tools/metabase-import/src/store.rs`: لم يتغير؛ الكتابة تمر بـ`dashboards::create_with_widgets` كما كانت، والمشروع داخل `WidgetInput`.
* `tools/metabase-import/tests/common/mod.rs` (جديد): `create_project` و`stdout` و`TestResult` مشتركة بين ملفي التكامل.
* `tools/metabase-import/tests/import.rs`: يستعمل المساعدات المشتركة بدل نسخته منها. التوقعات كما هي.
* `tools/metabase-import/tests/multi_project.rs` (جديد): تصدير مصنوع بقاعدتين مربوطتين (2 إلى shop و3 إلى crm) وقاعدة 9 بلا `--map`. لوحة «Mixed» (بطاقتان من shop وواحدة من crm وواحدة من القاعدة 9) ولوحة «Tie» (واحدة لكل مشروع، وبطاقة crm أولاً). crm يُنشأ أولاً فرقمه أصغر. يتحقق من التجربة الجافة (لا شيء مكتوب، وسطور التقرير)، ومن الكتابة: اللوحتان في shop، ولا مجلد في crm، و`project_id` المخزّن لكل بطاقة (`crm.id` لبطاقات crm و`NULL` لبطاقات shop)، والفلاتر من بطاقات المشروعين، وأن التشغيل الثاني لا يضيف شيئاً.
* `tools/metabase-import/tests/fixtures/mixed/` (جديد): `cards.json` و`dashboards/1.json` و`dashboards/2.json` لهذا التصدير.
* `docs/deploy/metabase.md`: قسم «لوحة بطاقاتها من أكثر من قاعدة» (اختيار المشروع، والفلاتر، والبطاقة بلا `--map`، والتقرير، وصلاحية مستخدمي اللوحة لكل مشروع فيها). وصُحّحت الجملة القديمة: Field Filter داخل `[[ ]]` يُنقل منذ `import-filter-in-block`، مع تنبيه نطاق التاريخ، وأُضيف سبب الجدول المقروء بأكثر من اسم مستعار.
* `docs/reports/multi-project-import.md`: هذا التقرير.

## الفحوص (البند د)

`just check` كاملاً في الـworktree على `628a8b6`، بعد دمج `main` و`npm ci` (exit 0):

| الفحص | النتيجة |
|---|---|
| `scripts/check-rules.sh` والاختبار الذاتي | نجحا |
| `cargo fmt --all -- --check` | نجح |
| `cargo clippy --workspace --all-targets -- -D warnings` | نجح |
| `cargo test --workspace` | نجح: 484 اختباراً بلا فشل ولا `#[ignore]`. في `metabase-import`: 101 وحدة (كانت 95)، و9 تكامل، و2 تكامل للوحات المشتركة، و4 لسكربت التصدير |
| `npm run typecheck` و`npm run lint` | نجحا |
| `npm run test` | نجح (318) |
| `npm run build` | نجح |

`just mem` لم يُشغَّل: الأداة خارج مسار الاستعلام، وملف المسار يقول إنه لا يلزم.

## الافتراضات

1. **التساوي بين مشروعين:** يُقارن أصغر رقم قاعدة Metabase بين بطاقات كل مشروع. إن رُبطت قاعدتان بمشروع واحد (`--map 2=shop --map 7=shop`) فبطاقاتهما تُعدّ معاً لذلك المشروع.
2. **`project_id` المكتوب:** الأداة تكتب `None` لبطاقة مشروع اللوحة بنفسها، ولا تعتمد على تطبيع المخزن، حتى يطابق ما في الخطة ما يُحفظ.
3. **ترتيب سطر «بطاقاتها من كل مشروع»:** بالقاعدة نفسها التي تختار مشروع اللوحة، فمشروع اللوحة أولاً دائماً.
4. **الصلاحيات:** الأداة لا تمنح أحداً صلاحية مشروع البطاقة. من لا صلاحية له على مشروع بطاقة يرى `403` لتلك البطاقة وحدها، وهذا مكتوب في `docs/deploy/metabase.md`.

## أسئلة مفتوحة

* تقرير `multi-project-store` ينبّه إلى أن الواجهة اليوم ترسل `PUT` البطاقة بلا `project_id` عند السحب والحفظ، فيضيع مشروع البطاقة المنقولة. هذا من نصيب `multi-project-web`؛ إن نُقلت لوحات مشتركة قبل دمجه فأول سحب لبطاقة من مشروع آخر يعيدها إلى مشروع اللوحة.
* لم تُشغَّل الأداة على التصدير الحقيقي (ممنوع على المسار). المتوقع أن اللوحات الأربع المرفوضة سابقاً تُنقل الآن؛ يتحقق المالك بتجربة جافة.

# تقرير الإغلاق: مسار server-query

الشرائح الخمس اكتملت، كل شريحة في commit، ودُمج `main` (ومعه `auth-hardening`) بلا تعارض. الخادم صار ينفّذ البطاقات ويصدّرها ويعاين SQL ويختبر الاتصال، مع كاش وسجل.

## المسارات الجديدة (تحت `/api/v1`)

| المسار | الصلاحية | ملاحظة |
|---|---|---|
| `POST /widgets/{id}/run` | المجلد | يمر بالكاش |
| `POST /widgets/{id}/export.csv` | المجلد | لا يمر بالكاش |
| `POST /projects/{id}/preview-sql` | مدير | لا يمر بالكاش |
| `POST /admin/projects/{id}/test` | مدير | يعمل على المشروع المعطّل أيضاً |

الأشكال كلها مكتوبة في القسم 8 (commit مستقل قبل الكود).

## الملفات
* `PROJECT_PLAN.md`: كتلة "التنفيذ والتصدير والمعاينة واختبار الاتصال" في فقرة "أشكال مشتركة" فقط.
* `Cargo.toml` (الجذر): سطر `moka` بميزة `sync` وحدها، بلا ميزات افتراضية. `Cargo.lock` تغيّر تبعاً.
* `frontend/src/i18n/ar.json`: سطر `errors.project_inactive` فقط.
* `scripts/test-db.sh`: يشغّل اختبارات `bi-server` الحية أيضاً (`--features bi-engine/live-db,bi-server/live-db`). ملف المسار سمح بتوسيعه.
* `crates/bi-server/Cargo.toml`: `bi-engine` و`futures-util` و`moka`، وميزة `live-db`.
* `crates/bi-server/src/config.rs`: `MAX_CONCURRENT_QUERIES` (افتراضياً 4، ويُرفض الصفر وغير الرقم).
* `crates/bi-server/src/state.rs`: `Sources` و`QueryLimiter` والكاش في `AppState`، نسخة واحدة لكل منها، و`AppState::new`.
* `crates/bi-server/src/main.rs`: يبني الحالة بـ`AppState::new`.
* `crates/bi-server/src/error.rs`: `AppError::Engine` (الرمز من المحرك، وحالة HTTP حسب الجدول في القسم 8)، و`ProjectInactive` (409). حُذف `SourceKindUnsupported` لأن رمز المحرك نفسه يحل محله.
* `crates/bi-server/src/rbac.rs`: `can_open_folder` (المشروع ظاهر والمجلد ظاهر)، يستعملها `GET /dashboards/:id` والتنفيذ.
* `crates/bi-server/src/query/mod.rs` (جديد): تحويل المشروع إلى `ProjectSource` (المكان الوحيد)، و`runnable_source`، و`run_logged` (كل تنفيذ يمر بها ويكتب سجله)، وبناء رد JSON قطعاً، واختبار الاتصال، و`forget_project`.
* `crates/bi-server/src/query/filters.rs` (جديد): قيم الفلاتر مقابل فلاتر اللوحة، و`names_are_valid` المشتركة مع إدارة اللوحات.
* `crates/bi-server/src/query/log.rs` (جديد): كتابة صف `query_logs`؛ الفشل يُسجَّل بـ`tracing` ولا يُفشل الطلب.
* `crates/bi-server/src/query/cache.rs` (جديد): الكاش (`moka`).
* `crates/bi-server/src/routes/widgets.rs` (جديد): `run` و`export`.
* `crates/bi-server/src/routes/preview.rs` (جديد): معاينة SQL.
* `crates/bi-server/src/routes/mod.rs`: ربط المسارات الثلاثة، و`input` صار `pub(crate)`.
* `crates/bi-server/src/routes/admin/projects.rs`: `SourceKind::from_name` بدل القائمة الثابتة، وإبطال الـpool والكاش بعد التعديل والحذف، ومسار `test`.
* `crates/bi-server/src/routes/admin/mod.rs`: مسار `test`، وأُضيف لاختبار "403 لـviewer و401 بلا جلسة".
* `crates/bi-server/src/routes/admin/dashboards.rs`: يزيل كاش اللوحة بعد التعديل والحذف، ويستعمل `names_are_valid`.
* `crates/bi-server/src/routes/admin/widgets.rs`: يزيل كاش البطاقة بعد التعديل والحذف.
* `crates/bi-server/src/routes/dashboards.rs`: يستعمل `can_open_folder`، والسلوك لم يتغير.
* `crates/bi-server/src/test_support.rs`: الحالة عبر `AppState::new`، وfixtures جديدة (فلتر، لوحة بفلاتر، بطاقة بـSQL، قراءة `query_logs`، ومشروع على القاعدة الحية).
* `docs/reports/server-query.md`: هذا التقرير.

## كيف يعمل
* **ترتيب التنفيذ:** الجلسة، ثم المجلد والمشروع عبر `rbac`، ثم المشروع نشط، ثم الكاش (run فقط)، ثم المحرك. فحص الصلاحية يسبق الكاش دائماً.
* **الكاش:** المفتاح (البطاقة، وقيم الفلاتر مرتبة)، والعمر 60 ثانية، والحد 8 MB محسوباً بالبايت (جسم النتيجة وقيم الفلاتر)، ونتيجة فوق 1 MB أو مقطوعة أو خطأ لا تُحفظ. القطع المحفوظة تُقلَّص إلى حجمها الفعلي، فوزنها ذاكرتها الحقيقية. تعديل البطاقة أو لوحتها أو مشروعها أو حذفها يزيل مدخلاتها فوراً (`invalidate_entries_if`).
* **السجل:** صف لكل تنفيذ وصل المحرك: `dashboard` للتنفيذ، و`export` للتصدير، و`editor` للمعاينة. الإصابة من الكاش لا تُسجَّل، ولا الرفض قبل المحرك (صلاحية أو فلتر غير معرّف أو مشروع معطّل).
* **التصدير:** `text/csv`، و`Content-Disposition` باسم `widget-<id>.csv`، و`X-Row-Count` دائماً، و`X-Truncated: true` عند القطع فقط. الـBOM من المحرك.
* **إبطال الـpool:** `Sources::invalidate` يزيل الـpool فوراً، وإغلاقه يجري في مهمة `tokio::spawn` حتى لا ينتظر المدير الاستعلامات الجارية.
* لا SQL ولا قيم فلاتر ولا رابط في `tracing`؛ السطر الوحيد الجديد يذكر `project_id` ونص خطأ SQLite عند فشل كتابة السجل.

## الاختبارات المطلوبة في ملف المسار
| الشريحة | الاختبار | أين |
|---|---|---|
| 2 | تعديل المشروع يبطل الـpool | حي: `query::tests::changing_a_project_drops_its_pool` |
| 2 | مشروع معطّل لا يُنفَّذ عليه | `query::tests::an_inactive_project_runs_nothing` و`widgets::tests::an_inactive_project_runs_nothing` |
| 2 | متغير بيئة ناقص برمز بلا اسمه | `query::tests::a_missing_variable_answers_a_code_without_its_name` |
| 3 | `viewer` بلا صلاحية 403 | `a_viewer_without_the_folder_is_forbidden_and_nothing_runs` |
| 3 | فلتر غير معرّف يُرفض | `a_filter_the_dashboard_does_not_define_is_refused` |
| 3 | `DELETE` يرد `blocked` ويُسجَّل | `a_write_is_blocked_and_logged` |
| 3 | صف `query_logs` بالحالة الصحيحة | السابق، و`an_engine_error_is_logged_with_its_code`، وحياً `a_live_run_returns_the_rows_and_logs_them` |
| 4 | الطلب الثاني لا يصل المحرك | `a_cached_result_does_not_reach_the_engine_and_is_not_logged`، وحياً في `a_live_run_...` |
| 4 | قيم فلاتر مختلفة مفتاح مختلف | الاختباران السابقان، و`cache::tests::a_kept_result_comes_back_for_the_same_values_only` |
| 4 | بلا صلاحية لا يقرأ من الكاش | `the_folder_check_comes_before_the_cache` |
| 4 | تعديل البطاقة يزيل مدخلها | `editing_the_widget_drops_its_cached_result`، و`cache::tests::a_change_drops_the_entries_below_it` |
| 4 | الحد بالبايت يُحترم | `cache::tests::the_byte_limit_holds` |
| 5 | ترويستا القطع | `a_cut_export_says_so_in_its_headers_and_the_file_starts_with_a_bom`، وحياً `a_live_export_past_max_rows_is_cut` |
| 5 | BOM أول الملف | الاختباران السابقان، و`a_cut_export_body_is_data_only` |
| 5 | `viewer` لا يصل المعاينة | `preview::tests::a_viewer_cannot_preview` |

## بوابة الجودة
| الفحص | النتيجة |
|---|---|
| `just check` كاملاً بعد دمج `main` | نجح (check-rules وself-test، fmt، clippy، الاختبارات، typecheck، lint، اختبارات الواجهة، build) |
| `cargo test -p bi-server` | 129 اختباراً بعد الدمج |
| `cargo clippy -p bi-server --all-targets --features live-db -D warnings` | نجح |
| `just test-db` (قبل دمج main) | نجح على MySQL 8 وMariaDB 11: في `bi-server` 117 اختباراً منها 3 حية، والمحرك كما هو. شُغّل بمنافذ 33071/33072 واسم compose خاص، ولم تبقَ حاوية |
| `just mem 5` (macOS) | قبل المسار 8.5 MB بعد الهدوء، وبعده 11.2 MB، من حد 50 MB |

## افتراضات وأسئلة مفتوحة
1. **`just mem` لا يقيس مسار الاستعلام بعد:** السكربت يطلب `/health` فقط، فالزيادة (8.5 إلى 11.2 MB) من ربط `bi-engine` (`sqlx` لـMySQL وrustls) و`moka`، لا من حمل. قياس الحمل الحقيقي يبقى لمسار `mem-linux`.
2. **رموز الحالة لأخطاء التنفيذ:** 422 للاستعلام والفلاتر، و503 لقاعدة لا يُوصل إليها أو غير مضبوطة، و504 للمهلة، و409 `project_inactive` للمدير على مشروع معطّل (غيره يرى 403 كما في اللوحة). رموز المستعرض (`explorer_*` و`catalog_too_large`) وُضعت في 422 مؤقتاً؛ `server-explorer` قد يريد 404 لجدول غير موجود.
3. **اختبار الاتصال يعمل على المشروع المعطّل** حتى يُختبر قبل تفعيله، وهو لا يُسجَّل في `query_logs` لأن `source` لا يقبل غير الأربعة. هو `SELECT 1` عبر المسار الكامل (القالب والحارس والحد والجلسة).
4. **سباق صغير معروف:** تنفيذ بدأ قبل تعديل البطاقة وانتهى بعده قد يحفظ النتيجة القديمة حتى 60 ثانية. وكذلك طلب قرأ صف المشروع قبل تعديله قد يفتح pool بالإعدادات القديمة حتى التعديل التالي. لم أعالجهما لأن العلاج يحتاج رقم إصدار في الجداول.
5. **قيمة خارج `allowed_values`** تُرفض بـ422 `invalid_input` حين تكون القائمة غير فارغة. القيمة الفارغة مقبولة دائماً (تعني "بلا قيمة").
6. **جسم `run` و`export.csv` يتطلب `filters`** ولو فارغاً (`{"filters": {}}`)، اتساقاً مع قاعدة "كل الحقول إلزامية".
7. **اسم ملف التصدير** `widget-<id>.csv` لا عنوان البطاقة، لأن العنوان العربي يحتاج ترميز `filename*` في الترويسة. الواجهة تستطيع تسمية الـBlob بما تريد.
8. لم أحذف الـworktree ولا `target/` المشترك، وتركتهما للمدير بعد مراجعة `main`.
